"""Shared preprocessing, calibration and metric helpers for the eye classifier.

These helpers are deliberately kept identical to the serving code in
``backend/app/ai/preprocessing.py`` and ``backend/app/ai/inference.py`` so a
model trained here sees exactly the same inputs and calibration in the backend:

* image: RGB, resized to ``input_size`` (224 x 224), scaled to [-1, 1]
  with ``(pixel / 127.5) - 1`` (MobileNetV2 ImageNet convention)
* calibration: temperature scaling applied to the probabilities
  ``softmax(log(p) / T)`` (the backend calls this ``_apply_temperature``)

Only numpy / Pillow / scipy are needed here, so the module also works in
notebooks and tests without TensorFlow.
"""

from __future__ import annotations

import io
import math
from pathlib import Path

import numpy as np
from PIL import Image

# Class order is fixed: index 0 -> "normal", 1 -> "cataract", 2 -> "pterygium".
CLASS_NAMES: tuple[str, ...] = ("normal", "cataract", "pterygium")
DEFAULT_INPUT_SIZE: tuple[int, int] = (224, 224)


def load_rgb_image(source) -> Image.Image:
    """Open a path / bytes / file object / PIL image and return an RGB image."""
    if isinstance(source, Image.Image):
        image = source
    elif isinstance(source, (bytes, bytearray)):
        image = Image.open(io.BytesIO(source))
    elif isinstance(source, (str, Path)):
        image = Image.open(source)
    else:
        image = Image.open(source)
    return image.convert("RGB")


def preprocess_image(source, input_size: tuple[int, int] = DEFAULT_INPUT_SIZE) -> np.ndarray:
    """Return a float32 array of shape (H, W, 3) scaled to [-1, 1]."""
    width, height = int(input_size[0]), int(input_size[1])
    image = load_rgb_image(source).resize((width, height), Image.BILINEAR)
    array = np.asarray(image, dtype=np.float32)
    return (array / 127.5) - 1.0


def softmax(logits, axis: int = -1) -> np.ndarray:
    values = np.asarray(logits, dtype=np.float64)
    shifted = values - np.max(values, axis=axis, keepdims=True)
    exponentials = np.exp(shifted)
    return exponentials / np.sum(exponentials, axis=axis, keepdims=True)


def _normalise_rows(probabilities) -> np.ndarray:
    values = np.clip(np.asarray(probabilities, dtype=np.float64), 1e-12, None)
    values = values / values.sum(axis=-1, keepdims=True)
    return values


def apply_temperature(probabilities, temperature: float) -> np.ndarray:
    """Temperature-scale probabilities: softmax(log(p) / T).

    T > 1 softens over-confident predictions, T < 1 sharpens them.
    Matches ``backend/app/ai/inference.py::_apply_temperature``.
    """
    values = _normalise_rows(probabilities)
    if temperature is None or temperature <= 0 or abs(float(temperature) - 1.0) < 1e-9:
        return values
    logits = np.log(values) / float(temperature)
    return softmax(logits, axis=-1)


def negative_log_likelihood(probabilities, labels, temperature: float = 1.0) -> float:
    """Mean negative log-likelihood of the true class after calibration."""
    calibrated = apply_temperature(probabilities, temperature)
    labels = np.asarray(labels, dtype=np.int64)
    picked = calibrated[np.arange(len(labels)), labels]
    return float(-np.mean(np.log(np.clip(picked, 1e-12, None))))


def fit_temperature(probabilities, labels, bounds: tuple[float, float] = (0.5, 5.0)) -> float:
    """Fit the temperature that minimises NLL on a held-out validation set.

    Follows the standard temperature-scaling recipe (Guo et al., 2017) except
    that the backbone already ends in a softmax, so the "logits" are
    ``log(probabilities)``. Returns 1.0 when the fit does not improve on T = 1.
    """
    probabilities = np.asarray(probabilities, dtype=np.float64)
    labels = np.asarray(labels, dtype=np.int64)
    if len(labels) == 0:
        return 1.0

    base_nll = negative_log_likelihood(probabilities, labels, 1.0)

    try:
        from scipy.optimize import minimize_scalar

        result = minimize_scalar(
            lambda value: negative_log_likelihood(probabilities, labels, float(value)),
            bounds=bounds,
            method="bounded",
            options={"xatol": 1e-4},
        )
        temperature = float(result.x)
        if not math.isfinite(temperature):
            return 1.0
        temperature = float(np.clip(temperature, bounds[0], bounds[1]))
    except Exception:  # pragma: no cover - scipy missing or optimisation failure
        grid = np.linspace(bounds[0], bounds[1], 181)
        scores = [negative_log_likelihood(probabilities, labels, float(value)) for value in grid]
        temperature = float(grid[int(np.argmin(scores))])

    if negative_log_likelihood(probabilities, labels, temperature) > base_nll + 1e-9:
        return 1.0
    return round(temperature, 4)


def expected_calibration_error(probabilities, labels, n_bins: int = 10) -> float:
    """Top-label Expected Calibration Error (ECE) with equal-width bins."""
    probabilities = np.asarray(probabilities, dtype=np.float64)
    labels = np.asarray(labels, dtype=np.int64)
    if len(labels) == 0:
        return 0.0

    confidence = probabilities.max(axis=1)
    predicted = probabilities.argmax(axis=1)
    correct = (predicted == labels).astype(np.float64)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for index in range(n_bins):
        lower, upper = bins[index], bins[index + 1]
        if index == n_bins - 1:
            mask = (confidence >= lower) & (confidence <= upper)
        else:
            mask = (confidence >= lower) & (confidence < upper)
        count = int(mask.sum())
        if count == 0:
            continue
        ece += (count / len(labels)) * abs(float(correct[mask].mean()) - float(confidence[mask].mean()))
    return float(ece)


def classification_metrics(
    probabilities,
    labels,
    class_names: tuple[str, ...] = CLASS_NAMES,
) -> dict:
    """Accuracy, balanced accuracy, per-class P/R/F1, macro F1, confusion matrix."""
    probabilities = np.asarray(probabilities, dtype=np.float64)
    labels = np.asarray(labels, dtype=np.int64)
    num_classes = len(class_names)
    predicted = probabilities.argmax(axis=1)

    confusion = np.zeros((num_classes, num_classes), dtype=int)
    for true_label, predicted_label in zip(labels, predicted):
        confusion[int(true_label), int(predicted_label)] += 1

    per_class = []
    recalls = []
    f1_scores = []
    for index, name in enumerate(class_names):
        true_positive = int(confusion[index, index])
        support = int(confusion[index, :].sum())
        predicted_count = int(confusion[:, index].sum())
        precision = true_positive / predicted_count if predicted_count else 0.0
        recall = true_positive / support if support else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
        recalls.append(recall)
        f1_scores.append(f1)
        per_class.append(
            {
                "class": name,
                "precision": round(precision, 4),
                "recall": round(recall, 4),
                "f1": round(f1, 4),
                "support": support,
            }
        )

    total = int(len(labels))
    accuracy = float((predicted == labels).mean()) if total else 0.0
    return {
        "samples": total,
        "accuracy": round(accuracy, 4),
        "balanced_accuracy": round(float(np.mean(recalls)), 4) if recalls else 0.0,
        "macro_f1": round(float(np.mean(f1_scores)), 4) if f1_scores else 0.0,
        "per_class": per_class,
        "confusion_matrix": confusion.tolist(),
        "labels": list(class_names),
    }


def format_confusion_matrix(metrics: dict) -> str:
    labels = metrics["labels"]
    matrix = metrics["confusion_matrix"]
    header = "| true \\ predicted | " + " | ".join(labels) + " |"
    divider = "|---" * (len(labels) + 1) + "|"
    rows = ["| **" + labels[row] + "** | " + " | ".join(str(value) for value in matrix[row]) + " |" for row in range(len(labels))]
    return "\n".join([header, divider, *rows])
