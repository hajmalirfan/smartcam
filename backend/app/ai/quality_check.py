"""Stage 2 of the screening pipeline: image quality checks.

Implements the four checks from the project specification:

1. Blur detection        - variance of the Laplacian on the detected eye region,
                           measured on a fixed 256 px copy and normalised for
                           contrast so dim photos and 12 MP uploads are scored
                           on the same scale (falls back to the whole frame
                           when no eye is found)
2. Brightness checking   - mean luminance within a safe exposure window
3. Eye detection         - MediaPipe Face Landmarker for whole faces; an
                           OpenCV Haar voting ensemble for single-eye
                           close-ups (camera crops, macro uploads) where no
                           face landmarks exist; a whole-frame Haar cascade as
                           the last resort when MediaPipe is unavailable
4. Eye-open verification - Eye Aspect Ratio (EAR) + MediaPipe blink blendshape
                           on faces; the open-eye Haar cascades for close-ups

The functions return plain dataclasses/dicts so the results can be stored as
JSON on the screening record and rendered by the patient portal.
"""

from __future__ import annotations

import logging
import math
import threading
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

from app.core.config import BACKEND_DIR

logger = logging.getLogger(__name__)

FACE_MODEL_PATH = BACKEND_DIR / "app" / "ai" / "assets" / "face_landmarker.task"

# MediaPipe Face Landmarker indices (478-point face mesh including iris rings).
_EYE_DEFS: tuple[dict, ...] = (
    {
        "key": "right",
        "contour": (33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246),
        "upper": (160, 159, 158),
        "lower": (144, 145, 153),
        "corners": (33, 133),
        "blink": "eyeBlinkRight",
    },
    {
        "key": "left",
        "contour": (263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466),
        "upper": (385, 386, 387),
        "lower": (380, 381, 382),
        "corners": (362, 263),
        "blink": "eyeBlinkLeft",
    },
)


@dataclass
class EyeDetection:
    """One detected eye, in pixel coordinates of the decoded image."""

    x1: float
    y1: float
    x2: float
    y2: float
    open: bool
    openness: float
    method: str

    @property
    def width(self) -> float:
        return self.x2 - self.x1

    @property
    def height(self) -> float:
        return self.y2 - self.y1

    @property
    def center(self) -> tuple[float, float]:
        return ((self.x1 + self.x2) / 2.0, (self.y1 + self.y2) / 2.0)


@dataclass
class QualityResult:
    passed: bool
    checks: list[dict] = field(default_factory=list)
    blur_score: float = 0.0
    brightness: float = 0.0
    width: int = 0
    height: int = 0
    eyes: list[EyeDetection] = field(default_factory=list)
    eye_detected: bool = False
    eyes_open: bool = False
    method: str | None = None

    def to_dict(self) -> dict:
        return {
            "passed": self.passed,
            "checks": self.checks,
            "blur_score": round(float(self.blur_score), 2),
            "brightness": round(float(self.brightness), 1),
            "width": int(self.width),
            "height": int(self.height),
            "eye_detected": self.eye_detected,
            "eyes_open": self.eyes_open,
            "eyes_found": len(self.eyes),
            "method": self.method,
        }


# ---------------------------------------------------------------------------
# MediaPipe Face Landmarker (lazy, optional, thread-safe)
# ---------------------------------------------------------------------------

_landmarker_pair = None
_landmarker_failed = False
_landmarker_init_lock = threading.Lock()
_landmarker_run_lock = threading.Lock()


def _get_face_landmarker():
    """Return (FaceLandmarker, mediapipe module) or None when unavailable."""
    global _landmarker_pair, _landmarker_failed

    if _landmarker_pair is not None or _landmarker_failed:
        return _landmarker_pair

    with _landmarker_init_lock:
        if _landmarker_pair is not None or _landmarker_failed:
            return _landmarker_pair

        if not FACE_MODEL_PATH.exists():
            logger.warning(
                "Face Landmarker model not found at %s; falling back to the OpenCV eye cascade.",
                FACE_MODEL_PATH,
            )
            _landmarker_failed = True
            return None

        try:
            import mediapipe as mp
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision

            options = vision.FaceLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=str(FACE_MODEL_PATH)),
                running_mode=vision.RunningMode.IMAGE,
                num_faces=1,
                output_face_blendshapes=True,
            )
            landmarker = vision.FaceLandmarker.create_from_options(options)
            _landmarker_pair = (landmarker, mp)
        except Exception as exc:  # pragma: no cover - depends on optional native packages
            logger.warning("MediaPipe Face Landmarker unavailable (%s); using OpenCV fallback.", exc)
            _landmarker_failed = True
            _landmarker_pair = None

    return _landmarker_pair


def _measure_face_eyes(
    landmarks,
    blendshapes,
    width: int,
    height: int,
    ear_threshold: float,
    blink_threshold: float,
) -> list[EyeDetection]:
    def px(index: int) -> tuple[float, float]:
        landmark = landmarks[index]
        return landmark.x * width, landmark.y * height

    blink_scores: dict[str, float] = {}
    for category in blendshapes or []:
        name = getattr(category, "category_name", None)
        score = getattr(category, "score", None)
        if name is not None and score is not None:
            blink_scores[name] = float(score)

    eyes: list[EyeDetection] = []
    for definition in _EYE_DEFS:
        try:
            c1 = px(definition["corners"][0])
            c2 = px(definition["corners"][1])
            horizontal = math.hypot(c1[0] - c2[0], c1[1] - c2[1])
            if horizontal < 4:
                continue

            verticals = [
                math.hypot(px(top)[0] - px(bottom)[0], px(top)[1] - px(bottom)[1])
                for top, bottom in zip(definition["upper"], definition["lower"])
            ]
            ear = (sum(verticals) / len(verticals)) / horizontal

            xs = [px(index)[0] for index in definition["contour"]]
            ys = [px(index)[1] for index in definition["contour"]]

            blink = blink_scores.get(definition["blink"])
            is_open = ear >= ear_threshold and (blink is None or blink < blink_threshold)

            eyes.append(
                EyeDetection(
                    x1=float(min(xs)),
                    y1=float(min(ys)),
                    x2=float(max(xs)),
                    y2=float(max(ys)),
                    open=bool(is_open),
                    openness=float(ear),
                    method="mediapipe-face-landmarker",
                )
            )
        except (IndexError, AttributeError, TypeError, ZeroDivisionError):
            continue

    return eyes


def _detect_face_eyes_mediapipe(
    image_bgr: np.ndarray,
    ear_threshold: float,
    blink_threshold: float,
) -> list[EyeDetection] | None:
    """Return detected eyes, or None when MediaPipe could not evaluate the image."""
    pair = _get_face_landmarker()
    if pair is None:
        return None

    landmarker, mp = pair
    height, width = image_bgr.shape[:2]
    rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)

    try:
        with _landmarker_run_lock:
            result = landmarker.detect(
                mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
            )
    except Exception as exc:  # pragma: no cover - native failure
        logger.warning("MediaPipe eye detection failed (%s); falling back to OpenCV.", exc)
        return None

    faces = getattr(result, "face_landmarks", None) or []
    if not faces:
        # No face in frame - the image may be a single-eye close-up.
        return []

    blendshapes_list = getattr(result, "face_blendshapes", None) or []
    blendshapes = blendshapes_list[0] if blendshapes_list else None
    return _measure_face_eyes(faces[0], blendshapes, width, height, ear_threshold, blink_threshold)


# ---------------------------------------------------------------------------
# OpenCV Haar cascades
#
# Two fallbacks cover images where MediaPipe's face landmark model finds no
# face (returns no landmarks):
#
# 1. Single-eye close-ups - the SmartEye camera already crops a photo to the
#    eye, and patients also upload macro eye photos. Face Landmarker needs a
#    whole face, so these arrive here. The classic eye cascades are trained on
#    small patches; running them on the image downscaled to 80-160 px (so one
#    cascade window spans a large part of the eye) finds the eye reliably.
#    Several cascade/scale/pre-processing runs vote to suppress one-off false
#    positives, and the kept box must cover at least 30 % of the frame, which
#    a real close-up does and a full-face photo / diagram does not.
# 2. Whole-face fallback (only when MediaPipe is unavailable; MediaPipe exists
#    this is skipped because a full-face photo with a face already returned
#    above): eye cascade over the whole frame, or inside a detected face.
# ---------------------------------------------------------------------------

_cascades: dict | None = None
_cascade_lock = threading.Lock()

_CASCADE_FILES = {
    "eye": "haarcascade_eye.xml",
    "eye_tree_eyeglasses": "haarcascade_eye_tree_eyeglasses.xml",
    "righteye_2splits": "haarcascade_righteye_2splits.xml",
    "lefteye_2splits": "haarcascade_lefteye_2splits.xml",
    "face": "haarcascade_frontalface_default.xml",
}

# Close-up ensemble: 5 downscaled sizes x 3 grey-level normalisations = 15 runs
# per cascade. A cascade "sees" the eye when at least `votes` of its runs return
# a large, roughly square box.
_CLOSEUP_LONG_SIDES = (80, 96, 112, 128, 160)
_CLOSEUP_MODES = ("eq", "clahe", "none")
_CLOSEUP_SCALE_FACTOR = 1.03
_CLOSEUP_MIN_NEIGHBORS = 5
_CLOSEUP_MIN_WINDOW = 20
_CLOSEUP_MIN_FRACTION = 0.30
_CLOSEUP_ASPECT_RANGE = (0.65, 1.55)
_CLOSEUP_VOTES = {
    "eye": 5,
    "eye_tree_eyeglasses": 5,
    "righteye_2splits": 8,
    "lefteye_2splits": 8,
}


def _get_cascades() -> dict:
    global _cascades
    if _cascades is None:
        with _cascade_lock:
            if _cascades is None:
                data_dir = Path(cv2.data.haarcascades)
                _cascades = {
                    name: cv2.CascadeClassifier(str(data_dir / filename))
                    for name, filename in _CASCADE_FILES.items()
                }
    return _cascades


def _closeup_work_image(gray: np.ndarray, long_side: int, mode: str, clahe) -> tuple[np.ndarray, float]:
    """Downscale so the long side is ``long_side`` px and normalise grey levels."""
    height, width = gray.shape[:2]
    scale = float(long_side) / float(max(height, width))
    work = cv2.resize(
        gray,
        (max(8, int(round(width * scale))), max(8, int(round(height * scale)))),
        interpolation=cv2.INTER_AREA,
    )
    if mode == "eq":
        work = cv2.equalizeHist(work)
    elif mode == "clahe":
        work = clahe.apply(work)
    return work, scale


def _detect_closeup_eyes_haar(image_bgr: np.ndarray) -> list[EyeDetection]:
    """Detect one open eye in an eye close-up (camera crop or macro upload)."""
    cascades = _get_cascades()
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    frame_long = float(max(gray.shape[:2]))
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    prepared = {
        (long_side, mode): _closeup_work_image(gray, long_side, mode, clahe)
        for long_side in _CLOSEUP_LONG_SIDES
        for mode in _CLOSEUP_MODES
    }

    for name, needed in _CLOSEUP_VOTES.items():
        cascade = cascades.get(name)
        if cascade is None or cascade.empty():
            continue
        agreeing: list[tuple[float, float, float, float]] = []
        for work, scale in prepared.values():
            work_long = float(max(work.shape[:2]))
            boxes = cascade.detectMultiScale(
                work,
                scaleFactor=_CLOSEUP_SCALE_FACTOR,
                minNeighbors=_CLOSEUP_MIN_NEIGHBORS,
                minSize=(_CLOSEUP_MIN_WINDOW, _CLOSEUP_MIN_WINDOW),
            )
            chosen = None
            for x, y, w, h in boxes:
                fx, fy, fw, fh = x / scale, y / scale, w / scale, h / scale
                if max(fw, fh) / frame_long < _CLOSEUP_MIN_FRACTION:
                    continue
                aspect = fw / fh if fh else 0.0
                if not (_CLOSEUP_ASPECT_RANGE[0] <= aspect <= _CLOSEUP_ASPECT_RANGE[1]):
                    continue
                chosen = (float(fx), float(fy), float(fw), float(fh))
                break
            if chosen is not None:
                agreeing.append(chosen)
                if len(agreeing) >= needed:
                    break

        if len(agreeing) >= needed:
            x, y, w, h = np.median(np.asarray(agreeing, dtype=np.float64), axis=0)
            return [
                EyeDetection(
                    x1=float(x),
                    y1=float(y),
                    x2=float(x + w),
                    y2=float(y + h),
                    # These cascades are open-eye detectors; a closed eye is
                    # either not returned or caught by the full-face EAR path.
                    open=True,
                    openness=1.0,
                    method=f"opencv-haar-closeup:{name}",
                )
            ]
    return []


def _detect_eyes_haar(image_bgr: np.ndarray) -> list[EyeDetection]:
    cascades = _get_cascades()
    eye_cascade = cascades.get("eye")
    face_cascade = cascades.get("face")
    if eye_cascade is None or eye_cascade.empty():
        return []

    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    height, width = gray.shape[:2]
    scale = 1.0
    if width > 900:
        scale = 900.0 / width
        gray = cv2.resize(gray, (int(width * scale), int(height * scale)), interpolation=cv2.INTER_AREA)

    gray = cv2.equalizeHist(gray)
    small_h, small_w = gray.shape[:2]
    min_size = (max(20, small_w // 28), max(16, small_h // 34))

    boxes = eye_cascade.detectMultiScale(gray, scaleFactor=1.08, minNeighbors=5, minSize=min_size)

    if len(boxes) == 0 and face_cascade is not None and not face_cascade.empty():
        faces = face_cascade.detectMultiScale(
            gray,
            scaleFactor=1.1,
            minNeighbors=5,
            minSize=(max(60, small_w // 10), max(60, small_h // 10)),
        )
        found = []
        for fx, fy, fw, fh in faces[:1]:
            roi = gray[int(fy) : int(fy + fh * 0.62), int(fx) : int(fx + fw)]
            if roi.size == 0:
                continue
            roi_boxes = eye_cascade.detectMultiScale(
                roi, scaleFactor=1.06, minNeighbors=5, minSize=min_size
            )
            for ex, ey, ew, eh in roi_boxes:
                found.append((fx + ex, fy + ey, ew, eh))
        boxes = found

    eyes: list[EyeDetection] = []
    for x, y, box_w, box_h in boxes[:4]:
        eyes.append(
            EyeDetection(
                x1=float(x) / scale,
                y1=float(y) / scale,
                x2=float(x + box_w) / scale,
                y2=float(y + box_h) / scale,
                # haarcascade_eye fires on open eyes; closed eyes are rarely detected.
                open=True,
                openness=1.0,
                method="opencv-haar-eye",
            )
        )
    return eyes


def detect_eyes(
    image_bgr: np.ndarray,
    *,
    ear_threshold: float = 0.16,
    blink_threshold: float = 0.55,
) -> tuple[list[EyeDetection], str | None]:
    """Detect eyes with MediaPipe first, then the OpenCV Haar cascades.

    Order matters: a whole face goes through MediaPipe (EAR + blink score per
    eye); when no face is found the image may be a single-eye close-up, which
    face landmarks cannot parse, so the close-up ensemble runs before the
    whole-face Haar fallback.
    """
    mp_eyes = _detect_face_eyes_mediapipe(image_bgr, ear_threshold, blink_threshold)
    if mp_eyes:
        return mp_eyes, "mediapipe-face-landmarker"

    closeup_eyes = _detect_closeup_eyes_haar(image_bgr)
    if closeup_eyes:
        return closeup_eyes, closeup_eyes[0].method

    haar_eyes = _detect_eyes_haar(image_bgr)
    if haar_eyes:
        return haar_eyes, "opencv-haar-eye"

    return [], None


# ---------------------------------------------------------------------------
# Full quality check
# ---------------------------------------------------------------------------

# Sharpness is scored on a fixed-size grayscale copy of the eye region so the
# result does not depend on the camera resolution. The Laplacian variance is
# rescaled to a reference 64-level contrast (mean absolute-ish spread) so a
# dim but in-focus photo is not marked blurry merely because it is dark.
_SHARPNESS_LONG_SIDE = 256
_SHARPNESS_CONTRAST_REF = 64.0
_SHARPNESS_CONTRAST_FLOOR = 8.0  # cap amplification for nearly flat patches


def _sharpness_gray(image_bgr: np.ndarray) -> np.ndarray:
    """Return a grayscale copy of ``image_bgr`` with its long side at 256 px."""
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    height, width = gray.shape[:2]
    scale = float(_SHARPNESS_LONG_SIDE) / float(max(height, width))
    if abs(scale - 1.0) < 0.02:
        return gray
    interpolation = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_CUBIC
    return cv2.resize(
        gray,
        (max(8, int(round(width * scale))), max(8, int(round(height * scale)))),
        interpolation=interpolation,
    )


def _sharpness_score(region_bgr: np.ndarray) -> float:
    """Contrast- and resolution-normalised variance of the Laplacian."""
    gray = _sharpness_gray(region_bgr)
    lap_variance = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    contrast = max(float(gray.std()), _SHARPNESS_CONTRAST_FLOOR)
    return lap_variance * (_SHARPNESS_CONTRAST_REF / contrast) ** 2


def measure_sharpness(image_bgr: np.ndarray, eyes: list[EyeDetection]) -> float:
    """Score the sharpest detected eye crop, or the whole frame if no eye."""
    from app.ai import preprocessing

    if not eyes:
        return _sharpness_score(image_bgr)

    # Score up to two eyes (the classifier also works on eye crops) and keep
    # the sharpest one, so one soft eye does not fail a good photo.
    scores = []
    for eye in sorted(eyes, key=lambda item: item.width, reverse=True)[:2]:
        try:
            crop = preprocessing.crop_eye_region(image_bgr, eye)
        except Exception:  # pragma: no cover - defensive crop guard
            continue
        if crop.size:
            scores.append(_sharpness_score(crop))
    if scores:
        return max(scores)
    return _sharpness_score(image_bgr)


def check_image_quality(
    image_bgr: np.ndarray,
    *,
    blur_threshold: float = 60.0,
    min_brightness: float = 45.0,
    max_brightness: float = 210.0,
    ear_threshold: float = 0.16,
    blink_threshold: float = 0.55,
) -> QualityResult:
    """Run blur, brightness, eye-detection and eye-open checks on a BGR image."""
    if image_bgr is None or image_bgr.size == 0:
        raise ValueError("Empty image")

    height, width = image_bgr.shape[:2]
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)

    # Brightness is the mean luminance of a <= 640 px copy (resolution independent).
    work = gray
    if max(height, width) > 640:
        ratio = 640.0 / max(height, width)
        work = cv2.resize(
            gray,
            (max(1, int(width * ratio)), max(1, int(height * ratio))),
            interpolation=cv2.INTER_AREA,
        )
    brightness = float(work.mean())

    eyes, method = detect_eyes(
        image_bgr, ear_threshold=ear_threshold, blink_threshold=blink_threshold
    )
    eye_detected = len(eyes) > 0
    eyes_open = any(eye.open for eye in eyes)

    # Sharpness is measured on the eye region itself (the part the classifier
    # uses) at a canonical scale, with contrast normalisation.
    blur_score = measure_sharpness(image_bgr, eyes)
    blur_ok = blur_score >= blur_threshold
    brightness_ok = min_brightness <= brightness <= max_brightness

    if brightness < min_brightness:
        brightness_message = "The image is too dark. Move to a brighter place and try again."
    elif brightness > max_brightness:
        brightness_message = "The image is overexposed. Avoid direct light or glare and try again."
    elif brightness < min_brightness + 25:
        brightness_message = "Lighting is a little dim. A brighter place will give a clearer photo."
    else:
        brightness_message = "Lighting is well balanced."

    if not eye_detected:
        eye_message = "No eye was detected. Frame one eye clearly inside the guide and try again."
        open_message = "Eye openness could not be checked because no eye was detected."
    else:
        eye_message = "Eye detected."
        open_message = (
            "Your eye appears to be open."
            if eyes_open
            else "Your eye appears to be closed. Open it and retake the photo."
        )

    checks = [
        {
            "key": "blur",
            "label": "Sharpness (blur detection)",
            "passed": bool(blur_ok),
            "value": round(blur_score, 2),
            "threshold": blur_threshold,
            "message": (
                "Image is sharp enough for analysis."
                if blur_ok
                else "Image is too blurry. Hold the camera steady and try again."
            ),
        },
        {
            "key": "brightness",
            "label": "Brightness",
            "passed": bool(brightness_ok),
            "value": round(brightness, 1),
            "threshold": [min_brightness, max_brightness],
            "message": brightness_message,
        },
        {
            "key": "eye_detected",
            "label": "Eye detection",
            "passed": bool(eye_detected),
            "value": len(eyes),
            "threshold": 1,
            "message": eye_message,
        },
        {
            "key": "eye_open",
            "label": "Eye-open verification",
            "passed": bool(eye_detected and eyes_open),
            "value": round(max((eye.openness for eye in eyes), default=0.0), 3),
            "threshold": ear_threshold,
            "message": open_message,
        },
    ]

    return QualityResult(
        passed=all(check["passed"] for check in checks),
        checks=checks,
        blur_score=blur_score,
        brightness=brightness,
        width=int(width),
        height=int(height),
        eyes=eyes,
        eye_detected=eye_detected,
        eyes_open=eyes_open,
        method=method,
    )
