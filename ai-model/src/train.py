"""Train the MobileNetV2 eye classifier (Normal / Cataract / Pterygium).

Example::

    python src/train.py --data-dir datasets/processed --epochs 20 --fine-tune-epochs 10

Outputs (in ``--output-dir``, default ``models/``):

* ``eye_classifier.keras`` - softmax model for the 3 classes
* ``metadata.json``       - model name/version, class order, input size, the
  fitted temperature and dataset/metric summaries
* ``dataset_split.json``  - exact train / val / test file lists
* ``training_report.json``- losses, accuracies and validation metrics

The exported files are exactly what ``backend/app/ai/model_loader.py`` expects;
copy both ``eye_classifier.keras`` and ``metadata.json`` to
``backend/app/ai/weights/`` to switch the backend from the demo heuristic to the
trained classifier.

Data: either class folders (``normal/``, ``cataract/``, ``pterygium/``) or a
``manifest.csv`` with ``path,label`` columns. Use eye close-ups (224 x 224 or
larger, one eye roughly centred) - the same framing SmartEye's camera produces.
"""

from __future__ import annotations

import argparse
import copy
import json
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

# Allow "python src/train.py" from the ai-model/ root (src/ is the script folder).
sys.path.insert(0, str(Path(__file__).resolve().parent))

from dataset_loader import (  # noqa: E402
    class_counts,
    discover_samples,
    load_split_arrays,
    make_dataset,
    stratified_split,
)
from model_utils import (  # noqa: E402
    default_data_dir,
    default_models_dir,
    save_split,
    utc_now,
    write_metadata,
)
from preprocessing import (  # noqa: E402
    CLASS_NAMES,
    DEFAULT_INPUT_SIZE,
    apply_temperature,
    classification_metrics,
    expected_calibration_error,
    fit_temperature,
    format_confusion_matrix,
    negative_log_likelihood,
)

MODEL_FILENAME = "eye_classifier.keras"


def parse_args(argv=None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", default=str(default_data_dir()), help="class folders or manifest.csv")
    parser.add_argument("--output-dir", default=str(default_models_dir()), help="where to write the model files")
    parser.add_argument("--epochs", type=int, default=20, help="epochs training the new classification head")
    parser.add_argument("--fine-tune-epochs", type=int, default=10, help="epochs fine-tuning the backbone (0 = skip)")
    parser.add_argument("--fine-tune-fraction", type=float, default=0.35, help="share of top MobileNetV2 layers to unfreeze")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--input-size", type=int, default=DEFAULT_INPUT_SIZE[0], help="square input size in pixels")
    parser.add_argument("--alpha", type=float, default=0.5, help="MobileNetV2 width multiplier (0.35, 0.5, 0.75, 1.0)")
    parser.add_argument("--dropout", type=float, default=0.3)
    parser.add_argument("--learning-rate", type=float, default=1e-3, help="head learning rate")
    parser.add_argument("--fine-tune-learning-rate", type=float, default=1e-5)
    parser.add_argument("--patience", type=int, default=5, help="early-stopping patience (epochs)")
    parser.add_argument("--val-fraction", type=float, default=0.15)
    parser.add_argument("--test-fraction", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--version", default="1.0.0")
    parser.add_argument("--model-name", default="mobilenetv2-eye-screener")
    parser.add_argument("--weights", choices=("imagenet", "none"), default="imagenet", help="backbone initial weights")
    parser.add_argument("--no-augment", action="store_true", help="disable training augmentation (debugging)")
    return parser.parse_args(argv)


def set_seeds(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)


def oversample_indices(labels: np.ndarray, seed: int) -> np.ndarray:
    """Repeat minority-class images so every class has the same number of samples."""
    rng = np.random.default_rng(seed)
    present = [int(value) for value in np.unique(labels)]
    counts = {label: int((labels == label).sum()) for label in present}
    target = max(counts.values())
    indices: list[np.ndarray] = []
    for label in present:
        bucket = np.flatnonzero(labels == label)
        if len(bucket) < target:
            extra = rng.choice(bucket, size=target - len(bucket), replace=True)
            bucket = np.concatenate([bucket, extra])
        indices.append(bucket)
    merged = np.concatenate(indices)
    rng.shuffle(merged)
    return merged


def build_model(input_size, alpha: float, dropout: float, num_classes: int, weights: str):
    import tensorflow as tf

    if isinstance(input_size, (tuple, list)):
        size = (int(input_size[0]), int(input_size[1]))
    else:
        size = (int(input_size), int(input_size))
    backbone = tf.keras.applications.MobileNetV2(
        input_shape=(*size, 3),
        include_top=False,
        weights="imagenet" if weights == "imagenet" else None,
        alpha=alpha,
    )
    backbone.trainable = False

    inputs = tf.keras.Input(shape=(*size, 3), name="eye_image")
    features = backbone(inputs, training=False)
    pooled = tf.keras.layers.GlobalAveragePooling2D(name="global_pool")(features)
    pooled = tf.keras.layers.Dropout(dropout, name="dropout")(pooled)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax", name="class_probabilities")(pooled)
    return tf.keras.Model(inputs=inputs, outputs=outputs, name="eye_classifier"), backbone


def main(argv=None) -> int:
    args = parse_args(argv)
    import tensorflow as tf

    tf.keras.utils.set_random_seed(args.seed)
    set_seeds(args.seed)

    data_dir = Path(args.data_dir)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    samples = discover_samples(data_dir)
    counts = class_counts(samples)
    print(f"Dataset: {len(samples)} images in {data_dir}")
    for name in CLASS_NAMES:
        print(f"  {name:<10} {counts[name]}")
    missing = [name for name in CLASS_NAMES if counts[name] == 0]
    if missing:
        raise SystemExit(f"Missing classes: {', '.join(missing)}. All of {CLASS_NAMES} need labelled images.")
    if sum(counts.values()) < 15:
        print("WARNING: fewer than 15 images in total - metrics will be unreliable. Collect more data.")

    split = stratified_split(
        samples,
        val_fraction=args.val_fraction,
        test_fraction=args.test_fraction,
        seed=args.seed,
    )
    for part in ("train", "val", "test"):
        print(f"  {part:<5} {len(split[part]):>4}  {class_counts(split[part])}")
    if not split["train"]:
        raise SystemExit("The training split is empty; add more images per class.")

    save_split(output_dir, data_dir, split, args.seed, args.val_fraction, args.test_fraction)

    input_size = (int(args.input_size), int(args.input_size))
    train_images, train_labels = load_split_arrays(split["train"], input_size)
    val_images, val_labels = load_split_arrays(split["val"], input_size) if split["val"] else (np.zeros((0, *input_size[::-1], 3), np.float32), np.zeros((0,), np.int64))
    test_images, test_labels = load_split_arrays(split["test"], input_size) if split["test"] else (np.zeros((0, *input_size[::-1], 3), np.float32), np.zeros((0,), np.int64))

    if len(val_images) == 0:
        print("WARNING: no validation images (need >= 3 images per class); early stopping falls back to training loss.")
        val_images = train_images
        val_labels = train_labels

    # Balance the classes by oversampling minority-class images (each epoch
    # sees the same number of images per class), then augment on the fly.
    train_order = oversample_indices(train_labels, args.seed)
    train_ds = make_dataset(
        train_images[train_order],
        train_labels[train_order],
        batch_size=args.batch_size,
        training=True,
        augment=not args.no_augment,
        seed=args.seed,
        input_size=input_size,
    )
    val_ds = make_dataset(val_images, val_labels, batch_size=args.batch_size, training=False)

    model, backbone = build_model(input_size, args.alpha, args.dropout, len(CLASS_NAMES), args.weights)
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=args.learning_rate),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    model.summary(print_fn=lambda line, **_: None)

    callbacks_head = [
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss", patience=args.patience, restore_best_weights=True, min_delta=1e-4, verbose=1
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss", factor=0.5, patience=max(1, args.patience // 2), min_lr=1e-7, verbose=1
        ),
    ]

    started = time.time()
    print(f"\nPhase 1/2: training the classification head for up to {args.epochs} epochs (backbone frozen)...")
    history_head = model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=args.epochs,
        callbacks=callbacks_head,
        shuffle=False,
        verbose=2,
    )
    head_val_loss = float(np.min(history_head.history.get("val_loss", [np.inf])))
    head_weights = copy.deepcopy(model.get_weights())
    best_val_accuracy = float(np.max(history_head.history.get("val_accuracy", [0.0])))
    print(f"Head: best val_loss={head_val_loss:.4f}, val_accuracy={best_val_accuracy:.4f}")

    fine_tune_epochs_run = 0
    if args.fine_tune_epochs > 0:
        cutoff = int(len(backbone.layers) * (1.0 - max(0.0, min(1.0, args.fine_tune_fraction))))
        for index, layer in enumerate(backbone.layers):
            if index < cutoff or isinstance(layer, tf.keras.layers.BatchNormalization):
                layer.trainable = False
            else:
                layer.trainable = True
        # Keras only counts weights of a nested model when the nested model
        # itself is trainable, so re-enable it after freezing the bottom layers.
        backbone.trainable = True
        trainable_count = sum(1 for layer in backbone.layers if layer.trainable)
        print(
            f"\nPhase 2/2: fine-tuning the top {trainable_count} backbone layers "
            f"for up to {args.fine_tune_epochs} epochs (lr={args.fine_tune_learning_rate})..."
        )
        model.compile(
            optimizer=tf.keras.optimizers.Adam(learning_rate=args.fine_tune_learning_rate),
            loss="sparse_categorical_crossentropy",
            metrics=["accuracy"],
        )
        callbacks_ft = [
            tf.keras.callbacks.EarlyStopping(
                monitor="val_loss", patience=args.patience, restore_best_weights=True, min_delta=1e-4, verbose=1
            ),
            tf.keras.callbacks.ReduceLROnPlateau(
                monitor="val_loss", factor=0.5, patience=max(1, args.patience // 2), min_lr=1e-8, verbose=1
            ),
        ]
        history_ft = model.fit(
            train_ds,
            validation_data=val_ds,
            epochs=args.fine_tune_epochs,
            callbacks=callbacks_ft,
            shuffle=False,
            verbose=2,
        )
        fine_tune_epochs_run = len(history_ft.history.get("loss", []))
        phase2_val_loss, phase2_val_acc = model.evaluate(val_ds, verbose=0)
        print(f"Fine-tune: best restored val_loss={phase2_val_loss:.4f}, val_accuracy={phase2_val_acc:.4f}")
        if float(phase2_val_loss) > head_val_loss + 1e-4:
            print("Fine-tuning did not beat the frozen-backbone model; keeping the phase-1 weights.")
            model.set_weights(head_weights)
        else:
            best_val_accuracy = max(best_val_accuracy, float(phase2_val_acc))

    # --- Calibration on the validation split ---------------------------------
    raw_probs = model.predict(val_images, batch_size=args.batch_size, verbose=0)
    raw_probs = np.asarray(raw_probs, dtype=np.float64)
    temperature = fit_temperature(raw_probs, val_labels)
    calibrated = apply_temperature(raw_probs, temperature)
    val_metrics = classification_metrics(calibrated, val_labels)
    val_metrics["ece"] = round(expected_calibration_error(calibrated, val_labels), 4)
    val_metrics["nll"] = round(negative_log_likelihood(raw_probs, val_labels, temperature), 4)

    print("\nValidation metrics (calibrated):")
    print(f"  accuracy={val_metrics['accuracy']:.4f}  macro_f1={val_metrics['macro_f1']:.4f}  "
          f"balanced_accuracy={val_metrics['balanced_accuracy']:.4f}  ECE={val_metrics['ece']:.4f}")
    print(f"  temperature={temperature}")
    print(format_confusion_matrix(val_metrics))

    test_metrics = None
    if len(test_images) > 0:
        raw_test = np.asarray(model.predict(test_images, batch_size=args.batch_size, verbose=0), dtype=np.float64)
        cal_test = apply_temperature(raw_test, temperature)
        test_metrics = classification_metrics(cal_test, test_labels)
        test_metrics["ece"] = round(expected_calibration_error(cal_test, test_labels), 4)
        test_metrics["nll"] = round(negative_log_likelihood(raw_test, test_labels, temperature), 4)
        print("\nHeld-out test metrics (calibrated, never seen during training):")
        print(f"  accuracy={test_metrics['accuracy']:.4f}  macro_f1={test_metrics['macro_f1']:.4f}  "
              f"balanced_accuracy={test_metrics['balanced_accuracy']:.4f}  ECE={test_metrics['ece']:.4f}")
        print(format_confusion_matrix(test_metrics))

    # --- Export ----------------------------------------------------------------
    model_path = output_dir / MODEL_FILENAME
    model.save(model_path)

    elapsed = round(time.time() - started, 1)
    metadata = {
        "model_name": args.model_name,
        "version": args.version,
        "class_names": list(CLASS_NAMES),
        "input_size": [input_size[0], input_size[1]],
        "temperature": temperature,
        "trained": True,
        "backbone": "MobileNetV2",
        "alpha": args.alpha,
        "preprocessing": "RGB, resize to input_size, (pixel / 127.5) - 1 -> [-1, 1]",
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "seed": args.seed,
        "dataset": {
            "samples": len(samples),
            "train": len(split["train"]),
            "val": len(split["val"]),
            "test": len(split["test"]),
            "per_class": counts,
        },
        "training": {
            "head_epochs": len(history_head.history.get("loss", [])),
            "fine_tune_epochs": fine_tune_epochs_run,
            "batch_size": args.batch_size,
            "best_val_accuracy": round(float(best_val_accuracy), 4),
            "seconds": elapsed,
        },
        "metrics": {
            "val": val_metrics,
            "test": test_metrics,
        },
    }
    write_metadata(output_dir, metadata)

    report = {
        "generated_at": utc_now(),
        "model_name": args.model_name,
        "version": args.version,
        "temperature": temperature,
        "validation": val_metrics,
        "test": test_metrics,
        "dataset": metadata["dataset"],
        "training": metadata["training"],
        "args": vars(args),
        "confusion_matrices": {
            "val": val_metrics["confusion_matrix"],
            "test": test_metrics["confusion_matrix"] if test_metrics else None,
        },
    }
    (output_dir / "training_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    print(f"\nExported:\n  {model_path}\n  {output_dir / 'metadata.json'}\n  {output_dir / 'training_report.json'}")
    print(
        "\nTo use the trained model in SmartEye, copy eye_classifier.keras and metadata.json to\n"
        "  backend/app/ai/weights/\n"
        "and restart the backend. Until then the backend keeps using the labelled demo heuristic."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
