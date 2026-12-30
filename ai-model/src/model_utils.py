"""Helpers shared by the calibration / evaluation / prediction scripts.

The serving code in ``backend/app/ai/inference.py`` loads the exported model as:

* ``models/eye_classifier.keras`` - Keras model with a softmax output layer
  whose columns follow ``metadata.json["class_names"]`` (normal, cataract,
  pterygium)
* ``models/metadata.json`` - ``model_name``, ``version``, ``class_names``,
  ``input_size`` and the temperature ``temperature`` used for calibration

Nothing in this module is imported by the backend; it is only used by the
offline tools in this folder.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from preprocessing import (
    CLASS_NAMES,
    DEFAULT_INPUT_SIZE,
    _normalise_rows,
    preprocess_image,
)

MODEL_FILENAME = "eye_classifier.keras"
METADATA_FILENAME = "metadata.json"


def default_models_dir() -> Path:
    return Path(__file__).resolve().parent.parent / "models"


def default_data_dir() -> Path:
    return Path(__file__).resolve().parent.parent / "datasets" / "processed"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def load_metadata(model_dir) -> dict:
    path = Path(model_dir) / METADATA_FILENAME
    if not path.is_file():
        raise FileNotFoundError(
            f"{path} was not found. Train a model first (python src/train.py) or point "
            "--model-dir at a folder containing eye_classifier.keras and metadata.json."
        )
    return json.loads(path.read_text(encoding="utf-8"))


def write_metadata(model_dir, metadata: dict) -> Path:
    path = Path(model_dir) / METADATA_FILENAME
    path.write_text(json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path


def load_classifier(model_dir=None):
    """Return ``(model, info)`` where info merges metadata with parsed fields."""
    import tensorflow as tf  # imported lazily so helper-only use stays light

    directory = Path(model_dir) if model_dir else default_models_dir()
    metadata = load_metadata(directory)
    model_path = directory / MODEL_FILENAME
    if not model_path.is_file():
        raise FileNotFoundError(
            f"{model_path} was not found. Train a model first (python src/train.py) "
            "or point --model-dir at the folder holding the exported files."
        )
    model = tf.keras.models.load_model(model_path, compile=False)

    class_names = tuple(str(name).lower() for name in (metadata.get("class_names") or CLASS_NAMES))
    if sorted(class_names) != sorted(CLASS_NAMES):
        raise ValueError(
            f"metadata.json class_names {class_names} do not match the expected classes {CLASS_NAMES}."
        )
    raw_size = metadata.get("input_size") or DEFAULT_INPUT_SIZE
    input_size = (int(raw_size[0]), int(raw_size[1]))
    temperature = float(metadata.get("temperature") or 1.0)
    if temperature <= 0:
        temperature = 1.0

    info = {
        "model_dir": str(directory),
        "model_name": str(metadata.get("model_name") or "mobilenetv2-eye-screener"),
        "version": str(metadata.get("version") or "1.0.0"),
        "class_names": class_names,
        "input_size": input_size,
        "temperature": temperature,
        "metadata": metadata,
    }
    return model, info


def _reorder_columns(probabilities: np.ndarray, class_names: tuple[str, ...]) -> np.ndarray:
    """Put probability columns in CLASS_NAMES order (normal, cataract, pterygium)."""
    probabilities = _normalise_rows(probabilities)
    if tuple(class_names) == CLASS_NAMES:
        return probabilities
    order = [class_names.index(name) for name in CLASS_NAMES]
    return probabilities[:, order]


def predict_probabilities(
    model,
    info: dict,
    images: np.ndarray,
    batch_size: int = 32,
) -> np.ndarray:
    """Raw (uncalibrated) class probabilities in CLASS_NAMES column order."""
    if len(images) == 0:
        return np.zeros((0, len(CLASS_NAMES)), dtype=np.float64)
    raw = model.predict(images.astype(np.float32), batch_size=batch_size, verbose=0)
    raw = np.atleast_2d(np.asarray(raw, dtype=np.float64))
    if raw.shape[1] != len(info["class_names"]):
        raise ValueError(
            f"Model returned {raw.shape[1]} columns but metadata lists {len(info['class_names'])} classes."
        )
    return _reorder_columns(raw, info["class_names"])


def preprocess_paths(paths, input_size=DEFAULT_INPUT_SIZE) -> np.ndarray:
    width, height = int(input_size[0]), int(input_size[1])
    batch = np.zeros((len(paths), height, width, 3), dtype=np.float32)
    for index, path in enumerate(paths):
        batch[index] = preprocess_image(path, (width, height))
    return batch


SPLIT_FILENAME = "dataset_split.json"


def save_split(model_dir, data_dir, split: dict, seed: int, val_fraction: float, test_fraction: float) -> Path:
    """Record exactly which files went into train / val / test for this model."""
    root = Path(data_dir).resolve()
    payload = {
        "seed": seed,
        "val_fraction": val_fraction,
        "test_fraction": test_fraction,
        "train": [],
        "val": [],
        "test": [],
    }
    for part in ("train", "val", "test"):
        for sample in split.get(part, []):
            try:
                relative = Path(sample.path).resolve().relative_to(root).as_posix()
            except ValueError:
                relative = str(Path(sample.path).resolve())
            payload[part].append(relative)

    path = Path(model_dir) / SPLIT_FILENAME
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return path


def resolve_split(
    data_dir,
    samples: list,
    model_dir,
    seed: int = 42,
    val_fraction: float = 0.15,
    test_fraction: float = 0.15,
    use_saved: bool = True,
) -> dict:
    """Use ``models/dataset_split.json`` when present, else rebuild the split.

    Rebuilding uses the same deterministic stratified split as ``train.py``
    (same seed and fractions over the same files), so evaluation on the test
    partition never leaks images the model was trained on.
    """
    from dataset_loader import stratified_split

    if use_saved and model_dir:
        path = Path(model_dir) / SPLIT_FILENAME
        if path.is_file():
            payload = json.loads(path.read_text(encoding="utf-8"))
            by_path = {str(Path(sample.path).resolve()): sample for sample in samples}
            split = {"train": [], "val": [], "test": []}
            root = Path(data_dir).resolve()
            for part in ("train", "val", "test"):
                for entry in payload.get(part) or []:
                    candidate = Path(entry)
                    if not candidate.is_absolute():
                        candidate = root / candidate
                    sample = by_path.get(str(candidate.resolve()))
                    if sample is not None:
                        split[part].append(sample)
            if split["val"] or split["test"]:
                return split

    return stratified_split(samples, val_fraction=val_fraction, test_fraction=test_fraction, seed=seed)
