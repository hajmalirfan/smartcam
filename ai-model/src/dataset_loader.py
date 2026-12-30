"""Dataset discovery, stratified splitting and tf.data pipelines.

Expected data layout (either one works)::

    data/
      normal/     IMG_0001.jpg ...
      cataract/   IMG_0100.jpg ...
      pterygium/  IMG_0200.jpg ...

or a ``data/manifest.csv`` with columns ``path,label`` (label is a class name
or a class index; paths are relative to the manifest). Images are expected to
be eye close-ups similar to what the SmartEye camera / upload flow produces
(one eye, roughly centred, at least 224 x 224 px recommended).

Only the training / validation / evaluation scripts use TensorFlow; the
helpers ``discover_samples`` and ``stratified_split`` work without it.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from preprocessing import CLASS_NAMES, DEFAULT_INPUT_SIZE, preprocess_image

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


@dataclass(frozen=True)
class Sample:
    path: Path
    label: int


def _label_index(raw: str, class_names: tuple[str, ...]) -> int:
    value = str(raw).strip().lower()
    if value in class_names:
        return class_names.index(value)
    try:
        index = int(value)
    except ValueError as exc:
        raise ValueError(f"Unknown class label {raw!r}; expected one of {class_names}") from exc
    if not 0 <= index < len(class_names):
        raise ValueError(f"Class index {index} is out of range for {class_names}")
    return index


def _class_from_directory(name: str, class_names: tuple[str, ...]) -> int | None:
    lowered = name.strip().lower()
    for index, class_name in enumerate(class_names):
        if lowered == class_name or lowered.startswith(class_name + "_") or lowered.startswith(class_name + "-"):
            return index
    return None


def discover_samples(data_dir, class_names: tuple[str, ...] = CLASS_NAMES) -> list[Sample]:
    """Find labelled images in ``data_dir`` (manifest.csv or class folders)."""
    root = Path(data_dir)
    if not root.exists():
        raise FileNotFoundError(
            f"Data directory {root} does not exist. Create class folders "
            f"({', '.join(class_names)}) or a manifest.csv inside it."
        )

    manifest = root / "manifest.csv"
    samples: list[Sample] = []

    if manifest.exists():
        with manifest.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            fields = {name.strip().lower(): name for name in (reader.fieldnames or [])}
            if "path" not in fields or "label" not in fields:
                raise ValueError("manifest.csv must contain 'path' and 'label' columns")
            for row in reader:
                raw_path = (row.get(fields["path"]) or "").strip()
                if not raw_path:
                    continue
                path = Path(raw_path)
                if not path.is_absolute():
                    path = root / path
                if not path.exists():
                    raise FileNotFoundError(f"manifest.csv references a missing file: {path}")
                samples.append(Sample(path=path, label=_label_index(row[fields["label"]], class_names)))
        return samples

    for entry in sorted(root.iterdir()):
        if not entry.is_dir():
            continue
        label = _class_from_directory(entry.name, class_names)
        if label is None:
            continue
        for path in sorted(entry.rglob("*")):
            if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS:
                samples.append(Sample(path=path, label=label))

    if not samples:
        raise ValueError(
            f"No labelled images found in {root}. Expected class folders "
            f"({', '.join(class_names)}) containing JPG/PNG files, or a manifest.csv."
        )
    return samples


def stratified_split(
    samples: list[Sample],
    val_fraction: float = 0.15,
    test_fraction: float = 0.15,
    seed: int = 42,
    class_names: tuple[str, ...] = CLASS_NAMES,
) -> dict[str, list[Sample]]:
    """Split per class so every class keeps its share in train / val / test.

    The split is deterministic for a given seed, so ``evaluate.py`` can rebuild
    exactly the same held-out test set that ``train.py`` never trained on.
    """
    if not samples:
        raise ValueError("No samples to split")
    if val_fraction < 0 or test_fraction < 0 or val_fraction + test_fraction >= 1:
        raise ValueError("val_fraction and test_fraction must be >= 0 and sum to less than 1")

    rng = np.random.default_rng(seed)
    split: dict[str, list[Sample]] = {"train": [], "val": [], "test": []}

    for class_index in range(len(class_names)):
        bucket = [sample for sample in samples if sample.label == class_index]
        if not bucket:
            continue
        order = rng.permutation(len(bucket))
        shuffled = [bucket[int(position)] for position in order]
        count = len(shuffled)

        n_val = max(1, int(round(count * val_fraction))) if count >= 3 and val_fraction > 0 else 0
        n_test = max(1, int(round(count * test_fraction))) if count >= 4 and test_fraction > 0 else 0
        # Always keep at least one training image per class.
        while count - n_val - n_test < 1 and (n_val > 0 or n_test > 0):
            if n_test >= n_val and n_test > 0:
                n_test -= 1
            elif n_val > 0:
                n_val -= 1

        split["val"].extend(shuffled[:n_val])
        split["test"].extend(shuffled[n_val : n_val + n_test])
        split["train"].extend(shuffled[n_val + n_test :])

    return split


def class_counts(samples: list[Sample], class_names: tuple[str, ...] = CLASS_NAMES) -> dict[str, int]:
    counts = {name: 0 for name in class_names}
    for sample in samples:
        counts[class_names[sample.label]] += 1
    return counts


def compute_class_weights(samples: list[Sample], class_names: tuple[str, ...] = CLASS_NAMES) -> dict[int, float]:
    """Balanced class weights (n_total / (n_classes * n_class)); missing classes get 0."""
    counts = class_counts(samples, class_names)
    total = max(1, len(samples))
    weights: dict[int, float] = {}
    for index, name in enumerate(class_names):
        count = counts[name]
        weights[index] = float(total / (len(class_names) * count)) if count else 0.0
    return weights


def load_split_arrays(samples: list[Sample], input_size: tuple[int, int] = DEFAULT_INPUT_SIZE):
    """Decode, preprocess and stack samples into (images, labels) numpy arrays."""
    images = np.zeros((len(samples), int(input_size[1]), int(input_size[0]), 3), dtype=np.float32)
    labels = np.zeros((len(samples),), dtype=np.int64)
    for index, sample in enumerate(samples):
        images[index] = preprocess_image(sample.path, input_size)
        labels[index] = sample.label
    return images, labels


def _augment(image, seed: int, input_size: tuple[int, int]):
    import tensorflow as tf

    height, width = int(input_size[1]), int(input_size[0])

    image = tf.image.random_flip_left_right(image, seed=seed)
    # Small zoom-in crop (86-100 % of the frame) then resize back.
    scale = tf.random.uniform((), 0.86, 1.0, seed=seed + 1)
    crop_h = tf.cast(tf.cast(height, tf.float32) * scale, tf.int32)
    crop_w = tf.cast(tf.cast(width, tf.float32) * scale, tf.int32)
    image = tf.image.random_crop(image, size=(crop_h, crop_w, 3), seed=seed + 2)
    image = tf.image.resize(image, (height, width), method="bilinear")
    # Mild photometric variation: different cameras, lamps and exposures.
    image = tf.image.random_brightness(image, max_delta=0.12, seed=seed + 3)
    image = tf.image.random_contrast(image, lower=0.85, upper=1.15, seed=seed + 4)
    image = tf.image.random_saturation(image, lower=0.85, upper=1.15, seed=seed + 5)
    return tf.clip_by_value(image, -1.0, 1.0)


def make_dataset(
    images: np.ndarray,
    labels: np.ndarray,
    batch_size: int = 32,
    *,
    training: bool = False,
    augment: bool = True,
    seed: int = 42,
    input_size: tuple[int, int] = DEFAULT_INPUT_SIZE,
):
    """Build a batched, prefetched tf.data.Dataset (images float32 [-1, 1])."""
    import tensorflow as tf

    dataset = tf.data.Dataset.from_tensor_slices((images, labels))
    if training:
        dataset = dataset.shuffle(buffer_size=min(len(images), 1000), seed=seed, reshuffle_each_iteration=True)
        if augment:
            dataset = dataset.map(
                lambda image, label: (_augment(image, seed, input_size), label),
                num_parallel_calls=tf.data.AUTOTUNE,
            )
    dataset = dataset.batch(batch_size, drop_remainder=False)
    return dataset.prefetch(tf.data.AUTOTUNE)
