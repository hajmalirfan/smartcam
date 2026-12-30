# Datasets

No patient or third-party images are shipped with the repository. Put your own
labelled eye images in `processed/` (preferred) or `raw/`.

## Layout

`src/dataset_loader.py` accepts either layout:

1. **Class folders** (used by `train.py` by default, `--data-dir datasets/processed`):

   ```text
   datasets/processed/
     normal/     IMG_0001.jpg  IMG_0002.png ...
     cataract/   IMG_0100.jpg ...
     pterygium/  IMG_0200.jpg ...
   ```

   Sub-folders inside a class folder are allowed. Supported extensions:
   `.jpg`, `.jpeg`, `.png`, `.bmp`, `.webp`.

2. **Manifest CSV** (`datasets/processed/manifest.csv`), if a folder layout is
   inconvenient or you want to keep patient IDs for a patient-level split:

   ```csv
   path,label,patient_id
   imgs/0001.jpg,normal,P001
   imgs/0002.jpg,cataract,P002
   ```

   Only `path` (relative to the manifest folder or absolute) and `label`
   (class name or class index `0/1/2`) are read; extra columns are ignored.

The `raw/{normal,cataract,pterygium}` folders are scratch space for original
photos before you crop them to eye close-ups and move them to `processed/`.
Empty `.gitkeep`-style folders are not needed; git does not track empty
directories.

## What the images should look like

The serving pipeline classifies **eye crops**, not full faces:

* one eye per image, roughly centred, the whole eye opening visible;
* at least 224 x 224 pixels recommended (smaller images are upscaled and lose
  detail; the SmartEye camera crop is typically 300-900 px wide);
* typical screening lighting, no heavy makeup/glasses glare if possible;
* the same framing as the camera guide: an eye inside an eye-shaped guide.

SmartEye's own camera already crops to the detected eye, and
`backend/app/ai/preprocessing.py::crop_eye_region` shows the exact crop
(eye landmark box expanded 1.12x horizontally and 0.82x vertically, clamped to
the image). For full-face photos, crop both eyes with that helper first so
training matches serving.

## Class definitions (project scope)

| Folder | Label | Meaning |
| --- | --- | --- |
| `normal` | Normal | No visible cataract or pterygium in the supplied label. |
| `cataract` | Cataract | Lens opacity / cloudy pupil visible in the image. |
| `pterygium` | Pterygium | Wing-shaped conjunctival tissue growing over the cornea. |

These are screening categories from the project brief, not a full
ophthalmological diagnosis.

## Suggested public sources (verify licences yourself)

Look for openly licensed anterior-segment / cataract / pterygium image sets on
Kaggle, Zenodo, Figshare, Mendeley Data or Hugging Face Datasets and record the
source, licence and citation for each batch in this folder. Do not upload
identifiable patient images without consent. If you cannot obtain enough
images for a class, it is better to document that limitation than to train on
a handful of web images and present the result as reliable.

## Splitting

`train.py` makes a deterministic stratified per-class split (default 70 / 15 /
15) and saves the exact file lists in `models/dataset_split.json`.
`evaluate.py` and `calibrate.py` reuse that file so the test split is never
used for training or temperature fitting.

**Multiple images per patient:** random splitting can put two photos of the
same eye in train and test, inflating accuracy. If you have several images per
patient, build the split yourself (e.g. create `train/`, `val/`, `test/`
folders with whole patients assigned to one split) and evaluate on the test
folder.
