"""Loads the trained MobileNetV2 eye classifier when weights are installed.

The training / evaluation scripts in ``smart-eye-screening/ai-model`` export:

    backend/app/ai/weights/eye_classifier.keras
    backend/app/ai/weights/metadata.json

``metadata.json`` example::

    {
      "model_name": "mobilenetv2-eye-screener",
      "version": "1.0.0",
      "class_names": ["normal", "cataract", "pterygium"],
      "input_size": [224, 224],
      "temperature": 1.25,
      "trained": true
    }

When the files are missing, ``load_trained_classifier`` returns None and the
inference module falls back to the documented demo heuristic (which is never
allowed to produce an ACCEPT decision by default).
"""

from __future__ import annotations

import json
import logging
import threading
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.core.config import get_settings

logger = logging.getLogger(__name__)

MODEL_FILENAME = "eye_classifier.keras"
METADATA_FILENAME = "metadata.json"


@dataclass(frozen=True)
class LoadedClassifier:
    model: object
    class_names: tuple[str, ...]
    input_size: tuple[int, int]
    temperature: float
    model_name: str
    version: str

    def predict_batch(self, batch: np.ndarray) -> np.ndarray:
        """Return raw class probabilities (before calibration) for a batch."""
        outputs = self.model(batch, training=False)
        if hasattr(outputs, "numpy"):
            outputs = outputs.numpy()
        return np.asarray(outputs, dtype=np.float64)


_cache: dict | None = None
_cache_lock = threading.Lock()


def _model_dir() -> Path:
    return Path(get_settings().ai_model_dir)


def _file_stamp(model_path: Path, metadata_path: Path) -> tuple[int, int, int, int]:
    model_stat = model_path.stat()
    meta_stat = metadata_path.stat()
    return (model_stat.st_mtime_ns, model_stat.st_size, meta_stat.st_mtime_ns, meta_stat.st_size)


def load_trained_classifier() -> LoadedClassifier | None:
    """Return the cached trained classifier, or None if no weights are installed."""
    global _cache

    directory = _model_dir()
    model_path = directory / MODEL_FILENAME
    metadata_path = directory / METADATA_FILENAME
    if not model_path.exists() or not metadata_path.exists():
        return None

    try:
        stamp = _file_stamp(model_path, metadata_path)
    except OSError:
        return None

    if _cache is not None and _cache["key"] == (str(model_path), stamp):
        return _cache["classifier"]

    with _cache_lock:
        if _cache is not None and _cache["key"] == (str(model_path), stamp):
            return _cache["classifier"]

        try:
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
            class_names = tuple(str(name).lower() for name in metadata.get("class_names") or ())
            if not class_names:
                raise ValueError("metadata.json is missing class_names")

            input_size = metadata.get("input_size") or [224, 224]
            input_size = (int(input_size[0]), int(input_size[1]))
            temperature = float(metadata.get("temperature") or 1.0)
            if temperature <= 0:
                temperature = 1.0

            import tensorflow as tf  # imported lazily: only needed when weights exist

            model = tf.keras.models.load_model(model_path, compile=False)
            classifier = LoadedClassifier(
                model=model,
                class_names=class_names,
                input_size=input_size,
                temperature=temperature,
                model_name=str(metadata.get("model_name") or "mobilenetv2-eye-screener"),
                version=str(metadata.get("version") or "1.0.0"),
            )
            _cache = {"key": (str(model_path), stamp), "classifier": classifier}
            logger.info("Loaded trained eye classifier %s v%s", classifier.model_name, classifier.version)
            return classifier
        except Exception as exc:  # pragma: no cover - depends on optional TensorFlow install
            logger.warning("Could not load trained eye classifier (%s); using demo heuristic.", exc)
            _cache = {"key": (str(model_path), stamp), "classifier": None}
            return None
