from typing import Literal

from pydantic import BaseModel, Field


class ChatTurn(BaseModel):
    """One previous message in the conversation, used when starting a fresh
    Gemini interaction (e.g. after the stored interaction has expired)."""

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    # ID of the previous Gemini interaction so the server-side conversation
    # state can be continued. Optional: without it a new conversation starts.
    previous_interaction_id: str | None = Field(default=None, max_length=512)
    # Recent transcript, only used as context when previous_interaction_id is
    # missing or no longer recognised by the API.
    history: list[ChatTurn] = Field(default_factory=list, max_length=24)
    # Interface language selected in the app; controls the reply language.
    language: Literal["en", "ta"] = "en"


class AssistantChatResponse(BaseModel):
    reply: str
    interaction_id: str | None = None
