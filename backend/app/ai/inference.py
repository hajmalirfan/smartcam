"""Stage 3 of the pipeline: AI classification.

Primary path: a transfer-learned MobileNetV2 model (``eye_classifier.keras``)
trained by the scripts in ``smart-eye-screening/ai-model``.

Fallback path (no trained weights installed yet): a transparent *demo
heuristic* built from two colour/texture cues in the eye crop. It exists so
the end-to-end screening workflow can be exercised before a real dataset is
collected; it is **not** a medical model and the decision engine never lets
it produce an ACCEPT decision unless explicitly configured to do so.
"""

from __future__ import annotations

import logging
import math
import threading
from dataclasses import dataclass

import cv2
import numpy as np

from app.ai.model_loader import load_trained_classifier
from app.ai.preprocessing import center_eye_crop, crop_eye_region, preprocess_for_model
from app.ai.quality_check import EyeDetection

logger = logging.getLogger(__name__)

CLASS_ORDER: tuple[str, ...] = ("normal", "cataract", "pterygium")
CLASS_LABELS: dict[str, str] = {
    "normal": "Normal",
    "cataract": "Cataract",
    "pterygium": "Pterygium",
}

HEURISTIC_NOTE = (
    "No trained MobileNetV2 weights are installed. These scores come from a "
    "demo image-analysis heuristic (pupil haze / redness cues) and are not "
    "clinically validated; uncertain cases are routed to human review."
)
TRAINED_NOTE = "Trained MobileNetV2 classifier. Not a medical diagnosis; clinical validation required."

_model_run_lock = threading.Lock()


@dataclass
class ClassificationResult:
    probabilities: dict[str, float]
    mode: str  # 'trained' | 'heuristic_demo'
    name: str
    version: str
    trained: bool
    note: str | None = None

    @property
    def top_class(self) -> str:
        return max(CLASS_ORDER, key=lambda label: (self.probabilities.get(label, 0.0), -CLASS_ORDER.index(label)))

    @property
    def top_confidence(self) -> float:
        return float(self.probabilities.get(self.top_class, 0.0))

    def ranked_probabilities(self) -> list[tuple[str, float]]:
        return sorted(
            ((label, float(self.probabilities.get(label, 0.0))) for label in CLASS_ORDER),
            key=lambda item: (-item[1], CLASS_ORDER.index(item[0])),
        )

    def info(self) -> dict:
        return {
            "mode": self.mode,
            "name": self.name,
            "version": self.version,
            "trained": self.trained,
            "note": self.note,
        }


def label_for(class_key: str | None) -> str | None:
    if not class_key:
        return None
    return CLASS_LABELS.get(class_key, class_key.replace("_", " ").title())


def _softmax(values: dict[str, float]) -> dict[str, float]:
    highest = max(values.values())
    exps = {key: math.exp(value - highest) for key, value in values.items()}
    total = sum(exps.values())
    if total <= 0:
        return {key: 1.0 / len(values) for key in values}
    return {key: value / total for key, value in exps.items()}


def _apply_temperature(probabilities: dict[str, float], temperature: float) -> dict[str, float]:
    if temperature <= 0 or abs(temperature - 1.0) < 1e-9:
        return dict(probabilities)
    logs = {key: math.log(max(value, 1e-12)) / temperature for key, value in probabilities.items()}
    return _softmax(logs)


def _normalise(probabilities: dict[str, float]) -> dict[str, float]:
    cleaned = {label: max(0.0, float(probabilities.get(label, 0.0))) for label in CLASS_ORDER}
    total = sum(cleaned.values())
    if total <= 0:
        return {label: 1.0 / len(CLASS_ORDER) for label in CLASS_ORDER}
    return {label: value / total for label, value in cleaned.items()}


# ---------------------------------------------------------------------------
# Trained MobileNetV2 path
# ---------------------------------------------------------------------------


def _classify_with_model(
    image_bgr: np.ndarray,
    eyes: list[EyeDetection],
    classifier,
) -> ClassificationResult:
    selected = eyes[:2] if eyes else []
    crops = [crop_eye_region(image_bgr, eye) for eye in selected] or [center_eye_crop(image_bgr)]
    batch = np.stack(
        [preprocess_for_model(crop, classifier.input_size) for crop in crops]
    ).astype(np.float32)

    with _model_run_lock:
        raw = classifier.predict_batch(batch)
    raw = np.atleast_2d(raw)

    per_eye: list[dict[str, float]] = []
    for row in raw:
        probabilities = {label: 0.0 for label in CLASS_ORDER}
        for index, class_name in enumerate(classifier.class_names):
            if class_name in probabilities and index < len(row):
                probabilities[class_name] = float(row[index])
        probabilities = _normalise(probabilities)
        per_eye.append(_apply_temperature(probabilities, classifier.temperature))

    averaged = {
        label: sum(probabilities[label] for probabilities in per_eye) / len(per_eye)
        for label in CLASS_ORDER
    }

    return ClassificationResult(
        probabilities=_normalise(averaged),
        mode="trained",
        name=classifier.model_name,
        version=classifier.version,
        trained=True,
        note=TRAINED_NOTE,
    )


# ---------------------------------------------------------------------------
# Demo heuristic fallback (no trained weights)
# ---------------------------------------------------------------------------


def _heuristic_eye_probabilities(crop_bgr: np.ndarray) -> dict[str, float]:
    """Demo-only colour/texture heuristic for a single eye close-up.

    * Cataract cue: bright, desaturated pixels inside the pupil disk (haze).
    * Pterygium cue: red/pink tissue fraction in the eye-opening region.

    The crop is the eye close-up produced by ``preprocessing.crop_eye_region``
    (eye bounding box expanded 1.12x horizontally and 0.82x vertically), so
    the eye opening sits in the centre of the crop.
    """
    height, width = crop_bgr.shape[:2]
    if height < 8 or width < 8:
        return {label: 1.0 / len(CLASS_ORDER) for label in CLASS_ORDER}

    work_w = 320
    work_h = max(8, int(round(height * work_w / width)))
    work = cv2.resize(crop_bgr, (work_w, work_h), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(work, cv2.COLOR_BGR2HSV)
    hue = hsv[:, :, 0].astype(np.float32)
    saturation = hsv[:, :, 1].astype(np.float32)
    value = hsv[:, :, 2].astype(np.float32)

    # Pupil disk at the centre of the eye crop.
    yy, xx = np.mgrid[0:work_h, 0:work_w].astype(np.float32)
    centre_x, centre_y = work_w * 0.5, work_h * 0.5
    pupil_radius = work_w * 0.055
    in_pupil = (xx - centre_x) ** 2 + (yy - centre_y) ** 2 <= pupil_radius**2
    if not np.any(in_pupil):
        return {label: 1.0 / len(CLASS_ORDER) for label in CLASS_ORDER}

    haze_fraction = float(((value[in_pupil] >= 115) & (saturation[in_pupil] <= 105)).mean())

    # Eye-opening region (the original eye bounding box inside the crop).
    eye_y1, eye_y2 = int(work_h * 0.36), max(int(work_h * 0.36) + 1, int(work_h * 0.64))
    eye_x1, eye_x2 = int(work_w * 0.28), max(int(work_w * 0.28) + 1, int(work_w * 0.72))
    region_hue = hue[eye_y1:eye_y2, eye_x1:eye_x2]
    region_sat = saturation[eye_y1:eye_y2, eye_x1:eye_x2]
    region_val = value[eye_y1:eye_y2, eye_x1:eye_x2]
    # Only a strongly red/pink hue counts: normal skin tones sit around hue
    # 7-15 in OpenCV's 0-179 scale, so a wider mask would flag every eyelid.
    red_mask = ((region_hue <= 5) | (region_hue >= 175)) & (region_sat >= 90) & (region_val >= 90)
    red_fraction = float(red_mask.mean())

    haze_evidence = float(np.clip((haze_fraction - 0.10) / 0.45, 0.0, 1.0))
    pterygium_evidence = float(np.clip((red_fraction - 0.04) / 0.20, 0.0, 1.0))

    # With no visual evidence the demo heuristic never claims high certainty
    # (top score lands in the 60-90% review band by design).
    suspicion = 1.0 - (1.0 - haze_evidence) * (1.0 - pterygium_evidence)
    logits = {
        "normal": 1.0 - 3.5 * suspicion,
        "cataract": -1.6 + 3.6 * haze_evidence,
        "pterygium": -1.6 + 3.6 * pterygium_evidence,
    }
    return _normalise(_softmax(logits))


def _classify_heuristic(image_bgr: np.ndarray, eyes: list[EyeDetection]) -> ClassificationResult:
    selected = eyes[:2] if eyes else []
    crops = [crop_eye_region(image_bgr, eye) for eye in selected] or [center_eye_crop(image_bgr)]
    per_eye = [_heuristic_eye_probabilities(crop) for crop in crops]
    averaged = {
        label: sum(probabilities[label] for probabilities in per_eye) / len(per_eye)
        for label in CLASS_ORDER
    }
    return ClassificationResult(
        probabilities=_normalise(averaged),
        mode="heuristic_demo",
        name="Heuristic demo classifier",
        version="0.1-demo",
        trained=False,
        note=HEURISTIC_NOTE,
    )


def classify_eye_image(image_bgr: np.ndarray, eyes: list[EyeDetection]) -> ClassificationResult:
    """Classify one eye image and return class probabilities."""
    classifier = load_trained_classifier()
    if classifier is not None:
        try:
            return _classify_with_model(image_bgr, eyes, classifier)
        except Exception as exc:  # pragma: no cover - native failures
            logger.warning("Trained classifier failed (%s); falling back to demo heuristic.", exc)
    return _classify_heuristic(image_bgr, eyes)
