"""Fit (or set) the temperature-scaling parameter of an exported model.

Temperature scaling rescales the model's probabilities without changing which
class wins: ``softmax(log(p) / T)``. T > 1 softens over-confident predictions,
T < 1 sharpens under-confident ones. The backend applies the temperature from
``metadata.json`` at serving time, so updating metadata is all that is needed.

Examples::

    python src/calibrate.py                       # fit T on the validation split, update metadata.json
    python src/calibrate.py --split test          # fit on the held-out test split (only for research!)
    python src/calibrate.py --temperature 1.25    # set a fixed value instead of fitting
    python src/calibrate.py --dry-run             # report only, do not touch metadata.json

The validation split is used by default because fitting on the test split
would leak test information into the deployed model.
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
    write_metadata,
)
from preprocessing import (  # noqa: E402
    CLASS_NAMES,
    apply_temperature,
    expected_calibration_error,
    fit_temperature,
    negative_log_likelihood,
)


def parse_args(argv=None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", default=str(default_data_dir()))
    parser.add_argument("--model-dir", default=str(default_models_dir()))
    parser.add_argument("--split", choices=("val", "test", "train"), default="val")
    parser.add_argument("--temperature", type=float, default=None, help="fixed temperature instead of fitting")
    parser.add_argument("--val-fraction", type=float, default=0.15)
    parser.add_argument("--test-fraction", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--rebuild-split", action="store_true", help="ignore dataset_split.json and rebuild the split")
    parser.add_argument("--dry-run", action="store_true", help="print the report but keep metadata.json unchanged")
    parser.add_argument("--output", default=None, help="report path (default: <model-dir>/calibration_report.json)")
    parser.add_argument("--batch-size", type=int, default=32)
    return parser.parse_args(argv)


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
    chosen = split.get(args.split) or []
    if not chosen:
        raise SystemExit(f"The {args.split} split is empty; cannot fit a temperature. Counts: {class_counts(samples)}")

    images, labels = load_split_arrays(chosen, info["input_size"])
    probabilities = predict_probabilities(model, info, images, batch_size=args.batch_size)

    old_temperature = float(info["temperature"])
    if args.temperature is not None:
        if not 0 < args.temperature <= 20:
            raise SystemExit("--temperature must be between 0 (exclusive) and 20.")
        new_temperature = round(float(args.temperature), 4)
        method = "fixed"
    else:
        new_temperature = fit_temperature(probabilities, labels)
        method = "temperature_scaling_nll"

    def scores(temperature: float) -> dict:
        calibrated = apply_temperature(probabilities, temperature)
        return {
            "temperature": temperature,
            "nll": round(negative_log_likelihood(probabilities, labels, temperature), 4),
            "ece": round(expected_calibration_error(calibrated, labels), 4),
        }

    before = scores(old_temperature)
    after = scores(new_temperature)

    report = {
        "generated_at": utc_now(),
        "model_name": info["model_name"],
        "version": info["version"],
        "split": args.split,
        "samples": len(chosen),
        "method": method,
        "before": before,
        "after": after,
        "previous_temperature": old_temperature,
        "new_temperature": new_temperature,
    }

    print(f"Calibration on the {args.split} split ({len(chosen)} images: {class_counts(chosen)})")
    print(f"  before: T={before['temperature']:.4f}  NLL={before['nll']:.4f}  ECE={before['ece']:.4f}")
    print(f"  after : T={after['temperature']:.4f}  NLL={after['nll']:.4f}  ECE={after['ece']:.4f}")
    if after["nll"] > before["nll"] + 1e-9 and args.temperature is None:
        print("  note: fitted temperature does not beat the current one on this split; keeping the old value.")

    if args.dry_run:
        print("Dry run: metadata.json was not modified.")
        return 0

    metadata = dict(info["metadata"])
    metadata["temperature"] = new_temperature
    metadata["calibrated_at"] = report["generated_at"]
    metadata["calibration"] = {
        "method": method,
        "split": args.split,
        "samples": len(chosen),
        "nll_before": before["nll"],
        "nll_after": after["nll"],
        "ece_before": before["ece"],
        "ece_after": after["ece"],
    }
    write_metadata(model_dir, metadata)

    output = Path(args.output) if args.output else model_dir / "calibration_report.json"
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"\nUpdated {model_dir / 'metadata.json'} (temperature={new_temperature}).")
    print(f"Wrote {output}")
    print("Restart the backend (or wait for its file-stamp check) to load the new temperature.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
