from datetime import datetime

from pydantic import BaseModel, ConfigDict


class EyeImageResponse(BaseModel):
    """Public metadata for an uploaded eye image."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    original_filename: str
    content_type: str
    file_size: int
    source: str
    created_at: datetime
