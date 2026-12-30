"""Stage 4 of the pipeline: confidence evaluation and the three-way decision.

Initial thresholds from the project specification (not clinically validated):

    confidence >= 0.90                 -> ACCEPT
    0.60 <= confidence < 0.90          -> HUMAN REVIEW
    confidence < 0.60 or invalid image -> REJECT

A failed quality check (Stage 2) always rejects the image before any
classification is considered. Low confidence never means "healthy": it routes
the image to a human reviewer or asks for a retake.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.ai.inference import ClassificationResult, label_for
from app.ai.quality_check import QualityResult

DECISION_LABELS = {
    "accept": "ACCEPT",
    "review": "HUMAN REVIEW",
    "reject": "REJECT",
}

CLASS_SUMMARIES = {
    "normal": "No features suggesting cataract or pterygium were detected.",
    "cataract": "Features that may be consistent with cataract were detected.",
    "pterygium": "Features that may be consistent with pterygium (a growth on the surface of the eye) were detected.",
}

CLASS_RECOMMENDATIONS = {
    "normal": (
        "Continue routine eye care and have a full eye examination at least once a year, "
        "or sooner if you notice any changes in your vision."
    ),
    "cataract": (
        "Book an appointment with an ophthalmologist or optometrist for a full eye examination. "
        "Cataract is treatable and an early assessment helps."
    ),
    "pterygium": (
        "Consult an eye care professional to confirm the finding. Use UV-protective eyewear and "
        "avoid dry, dusty or windy conditions."
    ),
}

REJECT_RECOMMENDATION = (
    "Retake the photo following the guidance above, or upload a clearer close-up of your eye. "
    "If you have eye symptoms or concerns, consult an eye care professional."
)

REVIEW_RECOMMENDATION = (
    "No action is needed right now. Your image has been placed in the review queue for a trained "
    "reviewer, who will check it before a final result is issued. Seek immediate care if you have "
    "eye pain, sudden vision changes or severe redness."
)

NOT_RUN_CLASSIFIER = {
    "mode": "not_run",
    "name": "Not run",
    "version": "-",
    "trained": False,
    "note": "Classification was skipped because the image did not pass the quality checks.",
}


@dataclass
class DecisionResult:
    decision: str  # 'accept' | 'review' | 'reject'
    label: str
    reasons: list[str]
    recommendation: str


@dataclass
class ReportPlan:
    title: str
    risk_level: str
    summary: str
    recommendation: str


def evaluate_decision(
    *,
    quality: QualityResult,
    classification: ClassificationResult | None,
    accept_threshold: float = 0.90,
    review_threshold: float = 0.60,
    allow_unverified_accept: bool = False,
) -> DecisionResult:
    """Apply the three-way decision logic to the quality and classification results."""
    if not quality.passed:
        reasons = [check["message"] for check in quality.checks if not check["passed"]]
        return DecisionResult(
            decision="reject",
            label=DECISION_LABELS["reject"],
            reasons=reasons or ["The image did not pass the quality checks."],
            recommendation=REJECT_RECOMMENDATION,
        )

    if classification is None or not classification.probabilities:
        return DecisionResult(
            decision="reject",
            label=DECISION_LABELS["reject"],
            reasons=["The image could not be analysed by the classifier."],
            recommendation=REJECT_RECOMMENDATION,
        )

    top_class = classification.top_class
    top_label = label_for(top_class) or top_class
    confidence = classification.top_confidence
    percent = round(confidence * 100)

    if confidence < review_threshold:
        return DecisionResult(
            decision="reject",
            label=DECISION_LABELS["reject"],
            reasons=[
                f"The classifier could not reach a reliable confidence for this image "
                f"(top prediction: {top_label}, {percent}%; minimum required: {round(review_threshold * 100)}%)."
            ],
            recommendation=(
                "Retake the photo in good, even lighting with the eye filling the guide, or upload a "
                "clearer image. Low confidence does not mean the eye is healthy - consult an eye care "
                "professional if you have any concerns."
            ),
        )

    if confidence >= accept_threshold and (classification.trained or allow_unverified_accept):
        return DecisionResult(
            decision="accept",
            label=DECISION_LABELS["accept"],
            reasons=[
                f"High confidence prediction: {top_label} ({percent}% >= {round(accept_threshold * 100)}%)."
            ],
            recommendation=CLASS_RECOMMENDATIONS.get(top_class, REVIEW_RECOMMENDATION),
        )

    reasons = [
        f"Confidence for {top_label} is {percent}%, which falls in the {round(review_threshold * 100)}-"
        f"{round(accept_threshold * 100)}% range. A trained reviewer should check this image."
    ]
    if not classification.trained and confidence >= accept_threshold:
        reasons.append(
            "The demo classifier is not a trained or validated AI model, so its result cannot be "
            "accepted automatically and is routed to human review."
        )
    return DecisionResult(
        decision="review",
        label=DECISION_LABELS["review"],
        reasons=reasons,
        recommendation=REVIEW_RECOMMENDATION,
    )


def build_report_plan(
    decision: DecisionResult,
    classification: ClassificationResult | None,
) -> ReportPlan | None:
    """Describe the report to create for ACCEPT / REVIEW outcomes (None for REJECT)."""
    if decision.decision == "reject" or classification is None:
        return None

    top_class = classification.top_class
    top_label = label_for(top_class) or top_class
    percent = round(classification.top_confidence * 100)
    summary = CLASS_SUMMARIES.get(top_class, "")
    recommendation = CLASS_RECOMMENDATIONS.get(top_class, REVIEW_RECOMMENDATION)

    if decision.decision == "accept":
        return ReportPlan(
            title="Eye Screening Report",
            risk_level="low" if top_class == "normal" else "high",
            summary=(
                f"AI screening result: {top_label} with {percent}% confidence. Decision: ACCEPT. {summary} "
                "This is a screening aid, not a medical diagnosis."
            ),
            recommendation=recommendation,
        )

    return ReportPlan(
        title="Eye Screening Report - Pending Review",
        risk_level="review",
        summary=(
            f"Preliminary result: {top_label} with {percent}% confidence - uncertain. "
            "The image has been placed in the specialist review queue for a trained reviewer. "
            f"{summary}"
        ),
        recommendation=REVIEW_RECOMMENDATION,
    )


def build_reviewer_accept_report(
    predicted_class: str | None,
    confidence: float | None,
    *,
    reviewer: str,
    note: str | None = None,
) -> ReportPlan:
    """Final report written when a reviewer accepts a pending screening."""
    top_class = predicted_class if predicted_class in CLASS_SUMMARIES else "normal"
    top_label = label_for(top_class) or top_class
    percent = round((confidence or 0.0) * 100)
    summary = (
        f"Specialist-reviewed screening result: {top_label} (AI confidence {percent}%). "
        f"{CLASS_SUMMARIES[top_class]} This is a screening aid, not a medical diagnosis."
    )
    recommendation = CLASS_RECOMMENDATIONS[top_class]
    reviewed_line = f"Reviewed by {reviewer}."
    if note:
        reviewed_line = f"{reviewed_line} Reviewer note: {note}"
    summary = f"{summary} {reviewed_line}"
    return ReportPlan(
        title="Eye Screening Report",
        risk_level="low" if top_class == "normal" else "high",
        summary=summary,
        recommendation=recommendation,
    )
