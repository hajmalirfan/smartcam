"""Evaluate an exported eye classifier on a held-out split.

Reports raw and temperature-calibrated accuracy, balanced accuracy, macro F1,
per-class precision / recall / F1, the confusion matrix, negative log
likelihood and Expected Calibration Error (ECE), and writes everything to
``models/evaluation_report.json`` for the project documentation.

Example::

    python src/evaluate.py                       # held-out test split (default)
    python src/evaluate.py --split val
    python src/evaluate.py --split all --output models/eval_all.json

The split is the one saved in ``models/dataset_split.json`` by ``train.py``
(falling back to the same deterministic stratified split when the file is
missing), so the test images were never used for training or calibration.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from dataset_loader import class_counts, discover_samples, load_split_arrays  # noqa: E402
from model_utils import (  # noqa: E402
    default_data_dir,
    default_models_dir,
    load_classifier,
    predict_probabilities,
    resolve_split,
    utc_now,
)
from preprocessing import (  # noqa: E402
    CLASS_NAMES,
    apply_temperature,
    classification_metrics,
    expected_calibration_error,
    format_confusion_matrix,
    negative_log_likelihood,
)


def parse_args(argv=None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", default=str(default_data_dir()))
    parser.add_argument("--model-dir", default=str(default_models_dir()))
    parser.add_argument("--split", choices=("train", "val", "test", "all"), default="test")
    parser.add_argument("--val-fraction", type=float, default=0.15)
    parser.add_argument("--test-fraction", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--rebuild-split", action="store_true", help="ignore dataset_split.json and rebuild the split")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--output", default=None, help="report path (default: <model-dir>/evaluation_report.json)")
    return parser.parse_args(argv)


def reliability_bins(probabilities: np.ndarray, labels: np.ndarray, n_bins: int = 10) -> list[dict]:
    """Confidence vs. accuracy per equal-width confidence bin (for reliability diagrams)."""
    confidence = probabilities.max(axis=1)
    predicted = probabilities.argmax(axis=1)
    correct = (predicted == labels).astype(np.float64)
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins = []
    for index in range(n_bins):
        lower, upper = float(edges[index]), float(edges[index + 1])
        if index == n_bins - 1:
            mask = (confidence >= lower) & (confidence <= upper)
        else:
            mask = (confidence >= lower) & (confidence < upper)
        count = int(mask.sum())
        bins.append(
            {
                "lower": round(lower, 2),
                "upper": round(upper, 2),
                "count": count,
                "mean_confidence": round(float(confidence[mask].mean()), 4) if count else None,
                "accuracy": round(float(correct[mask].mean()), 4) if count else None,
            }
        )
    return bins


def evaluate_block(probabilities: np.ndarray, labels: np.ndarray, temperature: float) -> dict:
    calibrated = apply_temperature(probabilities, temperature)
    block = classification_metrics(calibrated, labels, CLASS_NAMES)
    block["ece"] = round(expected_calibration_error(calibrated, labels), 4)
    block["nll"] = round(negative_log_likelihood(probabilities, labels, temperature), 4)
    block["temperature"] = temperature
    return block


def print_block(title: str, block: dict) -> None:
    print(f"\n{title}")
    print(
        f"  samples={block['samples']}  accuracy={block['accuracy']:.4f}  "
        f"balanced_accuracy={block['balanced_accuracy']:.4f}  macro_f1={block['macro_f1']:.4f}"
    )
    print(f"  NLL={block['nll']:.4f}  ECE={block['ece']:.4f}  (temperature={block['temperature']})")
    print("  per class:")
    for row in block["per_class"]:
        print(
            f"    {row['class']:<10} precision={row['precision']:.4f}  recall={row['recall']:.4f}  "
            f"f1={row['f1']:.4f}  support={row['support']}"
        )
    print("  confusion matrix (rows = true, columns = predicted):")
    for line in format_confusion_matrix(block).splitlines():
        print("    " + line)


def main(argv=None) -> int:
    args = parse_args(argv)
    model_dir = Path(args.model_dir)
    data_dir = Path(args.data_dir)

    model, info = load_classifier(model_dir)
    samples = discover_samples(data_dir)
    split = resolve_split(
        data_dir,
        samples,
        model_dir,
        seed=args.seed,
        val_fraction=args.val_fraction,
        test_fraction=args.test_fraction,
        use_saved=not args.rebuild_split,
    )

    temperature = float(info["temperature"])
    print(f"Model: {info['model_name']} v{info['version']}  (temperature={temperature}, input={info['input_size']})")
    print(f"Dataset: {len(samples)} images in {data_dir}; overall per-class {class_counts(samples)}")

    if args.split == "all":
        chosen = list(split["train"]) + list(split["val"]) + list(split["test"])
    else:
        chosen = list(split.get(args.split) or [])
    if not chosen:
        raise SystemExit(f"The {args.split} split is empty. Check --data-dir / --split.")

    images, labels = load_split_arrays(chosen, info["input_size"])
    raw = predict_probabilities(model, info, images, batch_size=args.batch_size)

    raw_block = evaluate_block(raw, labels, 1.0)
    raw_block["ece"] = round(expected_calibration_error(apply_temperature(raw, 1.0), labels), 4)
    calibrated_block = evaluate_block(raw, labels, temperature)

    print_block(f"Uncalibrated (T=1.0) on {args.split}:", raw_block)
    print_block(f"Calibrated (T={temperature}) on {args.split}:", calibrated_block)

    report = {
        "generated_at": utc_now(),
        "model_name": info["model_name"],
        "version": info["version"],
        "model_dir": str(model_dir),
        "data_dir": str(data_dir),
        "split": args.split,
        "samples": len(chosen),
        "class_counts": class_counts(chosen),
        "uncalibrated": raw_block,
        "calibrated": calibrated_block,
        "reliability_bins": reliability_bins(apply_temperature(raw, temperature), labels),
    }

    output = Path(args.output) if args.output else model_dir / "evaluation_report.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote {output}")
    print(
        "\nNote: these numbers only describe the images in your dataset. Small, single-source\n"
        "datasets overstate real-world accuracy; SmartEye therefore sends sub-90 % results to\n"
        "human review and keeps REJECT/REVIEW thresholds configurable."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
