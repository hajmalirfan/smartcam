# Trained model artifacts

Nothing in this folder is a trained model by default. The binaries
(`eye_classifier.keras`, reports) are build outputs and are ignored by git; only
this README is tracked.

## Files produced by `src/train.py`

| File | Purpose |
| --- | --- |
| `eye_classifier.keras` | MobileNetV2 (ImageNet weights) + GlobalAveragePooling + Dropout + Dense(3, softmax). Input `(224, 224, 3)` in `[-1, 1]`, output `[normal, cataract, pterygium]`. |
| `metadata.json` | Read by the backend (`backend/app/ai/model_loader.py`): `model_name`, `version`, `class_names`, `input_size`, `temperature`, `trained`, plus dataset/metric summaries. |
| `dataset_split.json` | Exact train / val / test file lists used for this model, so `evaluate.py` and `calibrate.py` reuse the same split. |
| `training_report.json` | Loss/accuracy history summary, validation and held-out test metrics, confusion matrices, hyper-parameters. |
| `evaluation_report.json` | Written by `src/evaluate.py`: raw vs. calibrated metrics, per-class precision/recall/F1, confusion matrix, ECE and reliability bins. |
| `calibration_report.json` | Written by `src/calibrate.py`: temperature before/after and NLL/ECE on the chosen split. |

## Installing a trained model in SmartEye

Copy the two files the backend loads:

```powershell
Copy-Item models\eye_classifier.keras ..\backend\app\ai\weights\
Copy-Item models\metadata.json        ..\backend\app\ai\weights\
```

Restart the backend. On the next screening request `model_loader.py` loads
TensorFlow, the Keras model and `metadata.json` (file stamps are cached, so
replacing either file also triggers a reload). The API response then reports
`classifier.mode = "trained"`, `classifier.trained = true` and the real
`model_name` / `version`; the UI switches from the amber "Demo heuristic" chip
to the green "Trained model" chip and the demo notice disappears.

Remove (or rename) the two files to fall back to the demo heuristic.

## Expected format

`metadata.json` (only these keys are required by the backend):

```json
{
  "model_name": "mobilenetv2-eye-screener",
  "version": "1.0.0",
  "class_names": ["normal", "cataract", "pterygium"],
  "input_size": [224, 224],
  "temperature": 1.18,
  "trained": true
}
```

`class_names` must contain exactly `normal`, `cataract` and `pterygium` (any
order; the backend writes probabilities by name). The Keras model must be
loadable with `tf.keras.models.load_model(path, compile=False)` and output a
softmax row per input with one column per class in `class_names` order.

## Temperature scaling

The backend applies `softmax(log(p) / T)` per eye crop before averaging both
eyes (see `backend/app/ai/inference.py::_apply_temperature`). `T` is fitted on
the validation split by `train.py` and can be refitted without retraining:

```powershell
python src\calibrate.py --split val
```

## Honest limitations

* **Not clinically validated.** Metrics computed on a small self-collected
  dataset say nothing about performance in a clinic on different cameras,
  lighting, skin tones or disease stages. The decision thresholds (ACCEPT
  >= 90 %, REVIEW 60-90 %, REJECT < 60 %) are unvalidated starting points from
  the project plan and are configurable in the backend settings.
* **Only three classes.** Normal, cataract and pterygium are coarse labels.
  Other conditions (glaucoma, diabetic retinopathy, dry eye, infections,
  foreign bodies) are outside the model's scope and cannot be ruled out by a
  "Normal" prediction.
* **Eye-crop input.** The model was trained on eye close-ups comparable to the
  SmartEye camera crop (one eye, roughly centred). A full-face photo, a
  diagram or a very different crop is not a valid input; this is why the
  quality stage rejects images with no detected eye before classification.
* **No patient-level split by default.** If your dataset has several photos
  per patient, split by patient first (`manifest.csv`) before training,
  otherwise train and test can share the same eye and accuracy is inflated.
* **Class imbalance / rare classes.** Oversampling in `train.py` helps the loss
  see each class equally, but it cannot invent missing variation; collect more
  images for under-represented classes.
* **Demo fallback is not AI.** With no weights installed, the backend's
  `heuristic_demo` classifier only measures pupil haze (cataract cue) and red
  tissue area (pterygium cue) with fixed colour thresholds. It is labelled as a
  demo in the API and UI and never produces an ACCEPT decision by default
  (`AI_ALLOW_UNVERIFIED_ACCEPT=false`).
