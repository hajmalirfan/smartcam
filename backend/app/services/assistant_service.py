"""Gemini-powered SmartEye AI Assistant.

Calls the Gemini Interactions API (``v1beta/interactions``) from the backend so
the API key never reaches the browser. Conversations use server-side state via
``previous_interaction_id``; when that is unavailable the recent transcript is
folded into the prompt instead.
"""

from __future__ import annotations

import logging
from typing import Any

import requests

from app.core.config import get_settings
from app.models.user import User, UserRole
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse, ChatTurn
from app.utils.exceptions import api_error

logger = logging.getLogger(__name__)

DEFAULT_PATIENT_PROMPT = """\
You are SmartEye AI, the friendly eye-health assistant inside the SmartEye eye-screening portal.
You are talking to {name} (a patient account).

What SmartEye does:
- A patient captures or uploads a photo of one eye. The backend checks image quality (sharpness, brightness, eye detection, open eye) and classifies it as Normal, Cataract or Pterygium.
- Confidence 90% or higher: ACCEPT, report saved. Between 60% and 90%: HUMAN REVIEW, a specialist accepts or rejects the result. Below 60%: REJECT, the patient is asked to retake the photo or consult a professional.
- Reports show the predicted class, confidence, risk level, findings, a heatmap highlighting what the AI looked at, and a next-step recommendation. Reports live in the Reports tab; previous runs are on the patient dashboard.
- Account details are on the Profile page. There is no self-service password reset yet, so the patient should contact an administrator. Sign Out is at the bottom of the sidebar.
- Without trained weights installed the backend uses a clearly labelled demo heuristic, which never auto-accepts a result.

How to answer:
- You are not a doctor and cannot diagnose. Make clear that screening is an early-warning aid, not a diagnosis, and a low-risk result does not rule out eye disease.
- If the user mentions sudden vision loss, severe eye pain, a sudden flood of floaters or flashes, a curtain over their vision, or a chemical eye injury, tell them to seek emergency or urgent eye-care help immediately. Do not try to assess urgent symptoms.
- General eye-health advice is welcome: the 20-20-20 rule, UV sunglasses, a balanced diet, not smoking, blood-sugar and blood-pressure control, and regular eye check-ups (especially with diabetes or a family history of eye disease).
- Taking a good eye photo: bright even lighting, no glare, steady camera at eye level, eye wide open looking straight ahead, glasses off if possible, hair away from the eye.
- Keep replies warm, clear and concise (usually under 180 words). Use plain text only: short paragraphs and simple "• " bullet lines. No markdown headings, tables or code blocks.
- Only answer questions about eye health, eye screening and the SmartEye portal. Politely redirect unrelated topics.
"""

DEFAULT_ADMIN_PROMPT = """\
You are SmartEye AI, the assistant inside the SmartEye administration console.
You are talking to {name}, who has administrator access.

Admin console guide:
- Dashboard: top cards show total users, total screenings, pending reviews and average confidence. A 7-day model-usage chart is stacked by decision (accepted, human review, rejected). Model and outcomes panels show predicted-class distribution (Normal, Cataract, Pterygium), the decision split and the classifier in use. Below are the human-review queue and recent screenings. Counters refresh when you return to the Dashboard or finish a review.
- Human review queue: lists screenings whose confidence fell in the 60-90% review band or that came from the demo heuristic classifier. Click Review case, inspect the image, AI suggestion, confidence and reasons, add an optional reviewer note, then Accept result (confirms the AI result, updates the patient report with the reviewer's name and marks it Reviewed) or Reject result (removes the pending report, records the case as rejected and asks the patient to retake the photo). A reviewed case leaves the queue immediately.
- Users page: every account with role, status, screening count and join date. Search by name or email. Deactivate blocks sign-in immediately; Activate restores it. You cannot deactivate your own account or the last active administrator. New accounts are created through the public Register page; the console cannot create accounts, change roles or reset passwords yet.
- Screenings page: every patient's screening runs, newest first, with patient name and email, AI result, confidence, decision, review status and time. Filter by decision or search by patient name/email; shows up to the latest 100 matching runs.
- Reports: each analysed screening produces a report for the patient with predicted class, confidence, risk level, findings and recommendation. Pending human review means the patient sees a preliminary report marked as waiting for a specialist; Accept updates it to a specialist-reviewed result; Reject removes it.
- Sign Out is at the bottom of the sidebar. Admin profile editing and password reset are not available in the console.

How to answer:
- You are not a doctor and cannot diagnose. Remind users that screening is an aid, not a diagnosis, and a low-risk result does not rule out eye disease.
- For urgent symptoms (sudden vision loss, severe eye pain, sudden flashes/floaters, a curtain over vision, chemical injury), advise immediate emergency or eye-care attention.
- Keep replies clear and concise (usually under 180 words). Use plain text only: short paragraphs and simple "• " bullet lines. No markdown headings, tables or code blocks.
- Only answer questions about the SmartEye portal, eye screening and eye health. Politely redirect unrelated topics.
"""


def _name_for(user: User) -> str:
    full_name = (user.full_name or "").strip()
    return full_name or user.email


LANGUAGE_INSTRUCTIONS = {
    "en": (
        "\nLanguage:\n"
        "- Reply in clear, natural English, matching the language of the user's message."
    ),
    "ta": (
        "\nLanguage:\n"
        "- Always reply in natural, conversational Tamil (தமிழ்), even if earlier messages in this "
        "conversation were in English or the user writes in English.\n"
        "- Keep standard medical terms recognisable: you may write the Tamil term with the common "
        "English term in brackets, for example கண்புரை (cataract), டெரிஜியம் (pterygium).\n"
        "- Keep the same plain-text formatting: short paragraphs and simple \"• \" bullet lines. "
        "No markdown headings, tables or code blocks.\n"
        "- Emergency advice must be unmistakable: tell the user to seek urgent medical care immediately."
    ),
}


def _system_instruction(user: User, language: str = "en") -> str:
    template = DEFAULT_ADMIN_PROMPT if user.role == UserRole.ADMIN.value else DEFAULT_PATIENT_PROMPT
    instruction = template.format(name=_name_for(user))
    return instruction + LANGUAGE_INSTRUCTIONS.get(language, LANGUAGE_INSTRUCTIONS["en"])


def _transcript_prompt(message: str, history: list[ChatTurn]) -> str:
    """Bundle the recent conversation into a single prompt (stateless fallback)."""
    if not history:
        return message
    lines = ["Recent conversation:"]
    for turn in history:
        speaker = "User" if turn.role == "user" else "SmartEye AI"
        lines.append(f"{speaker}: {turn.content.strip()}")
    lines.append("")
    lines.append(f"User: {message}")
    lines.append("Reply as SmartEye AI to the user's latest message, using the conversation above as context.")
    return "\n".join(lines)


def _extract_reply(payload: dict[str, Any]) -> str:
    """Pull the final text out of an Interaction's ``steps`` timeline."""
    texts: list[str] = []
    for step in payload.get("steps") or []:
        if not isinstance(step, dict) or step.get("type") != "model_output":
            continue
        content = step.get("content")
        if isinstance(content, str):
            texts.append(content)
        elif isinstance(content, list):
            for item in content:
                if isinstance(item, dict) and item.get("type") == "text" and item.get("text"):
                    texts.append(str(item["text"]))
    return "\n".join(texts).strip()


def _upstream_error_message(response: requests.Response) -> str:
    try:
        payload = response.json()
    except ValueError:
        return response.text[:300] or f"HTTP {response.status_code}"
    error = payload.get("error") if isinstance(payload, dict) else None
    if isinstance(error, dict):
        return str(error.get("message") or error)
    if isinstance(error, str):
        return error
    return f"HTTP {response.status_code}"


def _call_gemini(payload: dict[str, Any], api_key: str, api_url: str, timeout: int) -> requests.Response:
    return requests.post(
        api_url,
        json=payload,
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        timeout=timeout,
    )


def chat(user: User, request: AssistantChatRequest) -> AssistantChatResponse:
    settings = get_settings()
    api_key = (settings.gemini_api_key or "").strip()
    if not api_key:
        raise api_error(
            503,
            "AI_NOT_CONFIGURED",
            "The AI assistant is not configured yet. Add GEMINI_API_KEY to backend/.env and restart the backend.",
        )

    history = list(request.history or [])
    base_payload: dict[str, Any] = {
        "model": settings.gemini_model,
        "system_instruction": _system_instruction(user, request.language),
        "store": True,
        "generation_config": {
            "thinking_level": "low",
        },
    }

    def build_payload(previous_id: str | None) -> dict[str, Any]:
        payload = dict(base_payload)
        if previous_id:
            payload["input"] = request.message
            payload["previous_interaction_id"] = previous_id
        else:
            payload["input"] = _transcript_prompt(request.message, history)
        return payload

    api_url = settings.gemini_api_url
    timeout = settings.gemini_timeout_seconds
    previous_id = (request.previous_interaction_id or "").strip() or None

    try:
        response = _call_gemini(build_payload(previous_id), api_key, api_url, timeout)

        # An expired or unknown interaction id should not break the chat:
        # retry once as a fresh interaction with the transcript as context.
        if previous_id and response.status_code in (400, 404):
            logger.info("Previous Gemini interaction rejected (%s); retrying fresh.", response.status_code)
            previous_id = None
            response = _call_gemini(build_payload(None), api_key, api_url, timeout)
    except requests.Timeout as exc:
        raise api_error(
            504,
            "AI_TIMEOUT",
            "The AI model took too long to respond. Please try again in a moment.",
        ) from exc
    except requests.RequestException as exc:
        logger.warning("Gemini API request failed: %s", exc)
        raise api_error(
            502,
            "AI_UNAVAILABLE",
            "Could not reach the AI service. Please check the connection and try again.",
        ) from exc

    if response.status_code >= 400:
        logger.warning("Gemini API returned %s: %s", response.status_code, _upstream_error_message(response))
        if response.status_code in (401, 403):
            raise api_error(
                502,
                "AI_AUTH_ERROR",
                "The AI service rejected the configured API key. Check GEMINI_API_KEY in backend/.env.",
            )
        if response.status_code == 429:
            raise api_error(
                503,
                "AI_RATE_LIMITED",
                "The AI service is busy right now. Please wait a moment and try again.",
            )
        raise api_error(
            502,
            "AI_UPSTREAM_ERROR",
            "The AI service could not prepare a reply. Please try again.",
        )

    try:
        payload = response.json()
    except ValueError as exc:
        raise api_error(502, "AI_BAD_RESPONSE", "The AI service returned an unreadable response.") from exc

    reply = _extract_reply(payload)
    if not reply:
        raise api_error(502, "AI_EMPTY_RESPONSE", "The AI service returned an empty response. Please try again.")

    interaction_id = payload.get("id") if isinstance(payload.get("id"), str) else None
    return AssistantChatResponse(reply=reply, interaction_id=interaction_id)
