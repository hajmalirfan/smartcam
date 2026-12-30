"""Run the exported eye classifier on one or more eye images.

Example::

    python src/predict.py eye1.jpg eye2.png --model-dir models
    python src/predict.py eye1.jpg --json

The image is resized to 224 x 224 and scaled to [-1, 1] exactly like the
backend's ``preprocess_for_model``; probabilities are temperature-calibrated
with the value stored in ``metadata.json``. For best results pass an eye
close-up (the crop SmartEye's camera produces). This is a research/debug tool -
it is not a medical device.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from model_utils import (  # noqa: E402
    default_models_dir,
    load_classifier,
    predict_probabilities,
    preprocess_paths,
)
from preprocessing import CLASS_NAMES, apply_temperature  # noqa: E402


def parse_args(argv=None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("images", nargs="+", help="eye image files (JPG, PNG, ...)")
    parser.add_argument("--model-dir", default=str(default_models_dir()))
    parser.add_argument("--top-k", type=int, default=3)
    parser.add_argument("--json", action="store_true", help="print machine-readable JSON")
    parser.add_argument("--batch-size", type=int, default=16)
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    model, info = load_classifier(args.model_dir)

    paths = [Path(value) for value in args.images]
    missing = [str(path) for path in paths if not path.is_file()]
    if missing:
        raise SystemExit(f"File not found: {', '.join(missing)}")

    images = preprocess_paths(paths, info["input_size"])
    raw = predict_probabilities(model, info, images, batch_size=args.batch_size)
    calibrated = apply_temperature(raw, float(info["temperature"]))
    top_k = max(1, min(int(args.top_k), len(CLASS_NAMES)))

    results = []
    for path, row in zip(paths, calibrated):
        ranking = sorted(zip(CLASS_NAMES, (float(value) for value in row)), key=lambda item: item[1], reverse=True)
        entry = {
            "path": str(path),
            "model": f"{info['model_name']} v{info['version']}",
            "temperature": info["temperature"],
            "predicted_class": ranking[0][0],
            "confidence": round(ranking[0][1], 4),
            "probabilities": {name: round(value, 6) for name, value in zip(CLASS_NAMES, row)},
            "top_k": [{"class": name, "probability": round(value, 6)} for name, value in ranking[:top_k]],
        }
        results.append(entry)
        if not args.json:
            print(f"\n{path}")
            print(f"  predicted: {entry['predicted_class']}  ({entry['confidence'] * 100:.1f}% after calibration)")
            for name, value in ranking[:top_k]:
                print(f"    {name:<10} {value * 100:6.2f}%")

    if args.json:
        print(json.dumps(results, indent=2))

    if not args.json:
        print(
            "\nReminder: thresholds in SmartEye (ACCEPT >= 90 %, REVIEW 60-90 %, REJECT < 60 %) are "
            "unvalidated starting points; a confident prediction is not a diagnosis."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
