"""Image decoding and eye-region preprocessing for the screening pipeline.

* JPG / PNG uploads are decoded with OpenCV.
* PDF uploads are rasterised (page 1) with PyMuPDF so the same pipeline runs.
* Every detected eye is cropped to an eye close-up and resized to the model
  input size (224 x 224 for MobileNetV2, ImageNet-style [-1, 1] scaling).
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import cv2
import numpy as np

if TYPE_CHECKING:  # pragma: no cover
    from app.ai.quality_check import EyeDetection

MODEL_INPUT_SIZE = (224, 224)
PDF_RENDER_MAX_SIDE = 1600


def decode_image_bytes(content: bytes) -> np.ndarray | None:
    """Decode JPG/PNG bytes into a BGR image, or None when unreadable."""
    if not content:
        return None
    buffer = np.frombuffer(content, dtype=np.uint8)
    return cv2.imdecode(buffer, cv2.IMREAD_COLOR)


def render_pdf_first_page(content: bytes, max_side: int = PDF_RENDER_MAX_SIDE) -> np.ndarray | None:
    """Rasterise the first page of a PDF into a BGR image."""
    try:
        try:
            import pymupdf as fitz  # PyMuPDF >= 1.24
        except ImportError:  # pragma: no cover - older PyMuPDF
            import fitz
    except ImportError:  # pragma: no cover - dependency declared in requirements.txt
        return None

    try:
        document = fitz.open(stream=content, filetype="pdf")
    except Exception:
        return None

    try:
        if document.page_count == 0:
            return None
        page = document.load_page(0)
        rect = page.rect
        longest = max(rect.width, rect.height) or 1.0
        zoom = min(2.5, max_side / longest)
        pixmap = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        if pixmap.width == 0 or pixmap.height == 0:
            return None
        rgb = np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(pixmap.height, pixmap.width, 3)
        return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    except Exception:
        return None
    finally:
        document.close()


def decode_upload(content: bytes, kind: str) -> np.ndarray | None:
    """Decode an uploaded JPG/PNG/PDF payload into a BGR image."""
    if kind == "pdf":
        return render_pdf_first_page(content)
    return decode_image_bytes(content)


def eye_crop_box(
    eye: "EyeDetection",
    width: int,
    height: int,
    *,
    pad_x: float = 1.12,
    min_pad_y: float = 0.82,
    height_factor: float = 1.15,
) -> tuple[int, int, int, int]:
    """Return (x, y, w, h) of an eye close-up: the eye plus eyelids only.

    Horizontally the crop extends 1.12 x the eye width either side of the eye
    centre; vertically it covers at least 0.82 x the eye width so the crop is
    roughly 2.24 : 1.64 and never includes the rest of the face.
    """
    eye_w = max(1.0, eye.width)
    eye_h = max(1.0, eye.height)
    cx, cy = eye.center
    half_w = eye_w * pad_x
    half_h = max(eye_w * min_pad_y, eye_h * height_factor)

    left, right = cx - half_w, cx + half_w
    top, bottom = cy - half_h, cy + half_h

    # Shift the window inside the frame while keeping its size when possible.
    crop_w = right - left
    crop_h = bottom - top
    if left < 0:
        right -= left
        left = 0
    elif right > width:
        left -= right - width
        right = width
    if top < 0:
        bottom -= top
        top = 0
    elif bottom > height:
        top -= bottom - height
        bottom = height

    left = max(0.0, left)
    top = max(0.0, top)
    right = min(float(width), max(right, left + 1.0))
    bottom = min(float(height), max(bottom, top + 1.0))

    x = int(round(left))
    y = int(round(top))
    w = max(1, int(round(right - left)))
    h = max(1, int(round(bottom - top)))
    w = min(w, width - x) if x < width else 1
    h = min(h, height - y) if y < height else 1
    return x, y, max(1, w), max(1, h)


def crop_eye_region(image_bgr: np.ndarray, eye: "EyeDetection") -> np.ndarray:
    height, width = image_bgr.shape[:2]
    x, y, w, h = eye_crop_box(eye, width, height)
    return image_bgr[y : y + h, x : x + w].copy()


def center_eye_crop(image_bgr: np.ndarray) -> np.ndarray:
    """Fallback crop (centre 60% band) used only if no eye box is available."""
    height, width = image_bgr.shape[:2]
    x1 = int(width * 0.2)
    x2 = int(width * 0.8)
    y1 = int(height * 0.25)
    y2 = int(height * 0.75)
    return image_bgr[y1:y2, x1:x2].copy()


def preprocess_for_model(
    crop_bgr: np.ndarray,
    input_size: tuple[int, int] = MODEL_INPUT_SIZE,
) -> np.ndarray:
    """Resize an eye crop and apply MobileNetV2 ImageNet scaling -> [-1, 1]."""
    target_w, target_h = int(input_size[0]), int(input_size[1])
    resized = cv2.resize(crop_bgr, (target_w, target_h), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32)
    return (rgb / 127.5) - 1.0
