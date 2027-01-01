# SmartEye — AI-assisted eye screening

<p align="center">
  <img src="docs/logo-full.png" alt="SmartEye — AI-Powered Eye Screening" width="560" />
</p>

SmartEye is an academic patient-portal project for preliminary eye screening.
A patient captures a photo of **one eye** with the camera (or uploads a JPG / PNG /
PDF up to 10 MB); the backend runs a four-stage pipeline and returns a quality
report, a preliminary class (Normal / Cataract / Pterygium) with a confidence
score, and a decision:

| Top calibrated confidence | Decision | What happens |
| --- | --- | --- |
| ≥ 90 % | **ACCEPT** | Report saved with the recommendation |
| 60 – 90 % | **HUMAN REVIEW** | Report saved as “In review”; a specialist accepts or rejects it |
| < 60 % | **REJECT** | No report; retake / consult guidance |

> **SmartEye is a screening aid, not a medical diagnosis.** The thresholds are
> unvalidated starting points from the project plan. A low confidence score does
> not mean the eye is healthy, and a high score does not prove disease is absent.
> Until a trained model is installed, the backend uses a clearly labelled demo
> heuristic (see below).

---

## Project structure

```text
smart-eye-screening/
  backend/            FastAPI + SQLAlchemy + PostgreSQL
    app/ai/           screening pipeline (OpenCV, MediaPipe, MobileNetV2 loader)
    app/api/v1/       auth, images, reports, screenings endpoints
    uploads/<user>/   stored patient images
  frontend/           React + Vite patient/doctor portal (port 5173)
  ai-model/           offline training / calibration / evaluation tools
    datasets/         your labelled eye images (not shipped)
    notebooks/        01..04 step-by-step notebooks
    src/              train.py, calibrate.py, evaluate.py, predict.py
    models/           exported model artifacts (empty by default)
```

## The four-stage screening pipeline

Implemented in `backend/app/ai/` and invoked by `POST /api/v1/screenings`
(multipart `file` + `source=camera|upload`; alias `POST /api/v1/screenings/analyze`).

### Stage 1 — Image capture

* **Open Camera** (`components/patient/CameraCapture.jsx`): the live camera view
  overlays an eye-shaped guide and requires a real-time eye detection before the
  shutter unlocks. Detection runs in the browser with
  `@mediapipe/tasks-vision` Face Landmarker (Video mode, GPU → CPU fallback,
  ~90 ms interval bucketed by video timestamp). The guide turns green only when
  an **open** eye is inside the target box with an eye width of at least 8.5 % of
  the frame. The captured JPEG is a crop around that eye (~2.1 × eye width by
  ~1.64 × eye width), not the whole face. Without a detected eye the capture
  button stays disabled and the modal reports “Place your eye inside the guide”.
* **Upload Image**: JPG / PNG / PDF (first page rasterised with PyMuPDF) up to
  10 MB, stored under `backend/uploads/<user_id>/`.
* Either path sends the photo straight into the pipeline and opens
  `/patient/screening/:screeningId`, a reload-safe result page.

### Stage 2 — Image quality checks (`quality_check.py`)

A frame must pass **all four** checks before classification runs:

| Check | Method | Threshold (default) |
| --- | --- | --- |
| Sharpness (blur) | Variance of the Laplacian | ≥ 60 |
| Brightness | Mean luminance | 45 – 210 (of 255) |
| Eye detection | MediaPipe Face Landmarker for whole faces; OpenCV Haar voting ensemble on 80–160 px downscales for single-eye close-ups (camera crops, macro uploads); whole-frame Haar fallback | at least 1 eye |
| Eye-open verification | Eye Aspect Ratio (EAR ≥ 0.16) + MediaPipe blink blendshape (< 0.55) on faces; open-eye Haar cascades for close-ups | eye open |

If any check fails the decision is **REJECT**, the classifier is `not_run`, and
no report is created. The result page shows each check with its measured value.

### Stage 3 — AI classification (`inference.py`)

* **Trained path**: a MobileNetV2 classifier (`eye_classifier.keras` +
  `metadata.json` in `backend/app/ai/weights/`). Input is the eye crop resized to
  224 × 224 in `[-1, 1]` (`(pixel / 127.5) - 1`), output softmax over
  `normal`, `cataract`, `pterygium`. Up to both detected eyes are classified and
  their temperature-calibrated probabilities averaged; the temperature `T` from
  `metadata.json` scales probabilities as `softmax(log(p) / T)`.
* **Fallback path (no weights installed)**: a transparent `heuristic_demo`
  classifier using pupil haze (cataract cue) and a strict red/pink hue mask
  (pterygium cue). It is labelled **Demo heuristic** in the UI and API. Because
  it is not a validated model, the decision engine never lets it produce ACCEPT
  unless `AI_ALLOW_UNVERIFIED_ACCEPT=true`; a normal-looking eye therefore lands
  in HUMAN REVIEW with a pending report.

No trained weights are shipped with the repository.

### Stage 4 — Decision (`decision_engine.py`)

* ACCEPT → report saved (`risk_level` from the predicted class) with the
  recommendation.
* HUMAN REVIEW → report saved with `risk_level = review` (“Pending Review /
  In review”) and the screening enters the reviewer queue.
* REJECT (quality failure, out-of-scope, or confidence < 60 %) → no report,
  retake / consult guidance.

### Reviewer workflow (admin)

* `GET /api/v1/screenings/review-queue` — pending HUMAN REVIEW results.
* `POST /api/v1/screenings/{id}/review` with `{"decision": "accept"|"reject", "note": "..."}`
  — accept updates the report to a confirmed specialist-reviewed result; reject
  removes the pending report.
* `GET /api/v1/screenings/{id}`, `GET /api/v1/screenings/{id}/image`,
  `GET /api/v1/screenings/{id}/report.pdf` return the patient's own screening,
  stored image and generated PDF report (404 for other users).

New tables `screenings` and `predictions` hold this data; existing `reports`,
`eye_images` and `users` tables are unchanged.

### Admin account and console

Public registration only creates patient accounts. Create (or reset) an
administrator from the project root; credentials are read from environment
variables or `--email` / `--password` / `--name`:

```powershell
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "choose-a-strong-password"
$env:ADMIN_NAME = "Administrator"
.\backend\.venv\Scripts\python.exe scripts\create_admin.py
```

Administrators sign in with their email and password, just like patients. The
backend checks the account role and returns an access/refresh token pair after
successful authentication; the frontend then routes administrators to `/admin`.

Signing in with an administrator account lands on `/admin`. The console provides:

* **Dashboard** (`/admin`) — user, screening, pending-review and
  average-confidence counters; a 7-day stacked screening-activity chart;
  predicted-class and decision breakdowns; the human-review queue with eye-image
  preview and accept/reject modal; and recent screenings.
* **Users** (`/admin/users`) — search accounts and activate or deactivate them.
  Administrators cannot deactivate their own account or the last active admin.
* **Screenings** (`/admin/screenings`) — every patient screening, filtered by
  decision or searched by patient name/email.
* **AI Assistant** (`/admin/assistant`) — a dedicated chat page plus the floating
  SmartEye AI launcher on every other admin page (the same chatbox patients use).
  For administrators it answers console questions — dashboard metrics, user
  management, the review queue, screenings and reports — before falling back to
  the shared eye-health knowledge base. Conversations persist per account in the
  browser. Replies are generated by Google Gemini through the backend
  (`POST /api/v1/assistant/chat`, Interactions API, default model
  `gemini-4-hydrogen`) using the server-side `GEMINI_API_KEY`; if the AI service
  is unreachable, the assistant falls back to the built-in on-device rules.

Admin endpoints (all require an admin token; patient tokens receive 403):
`GET /api/v1/admin/overview`, `GET /api/v1/admin/users`,
`PATCH /api/v1/admin/users/{id}/status`, `GET /api/v1/admin/screenings` and
`GET /api/v1/admin/screenings/{id}/image` (streams any patient's stored image
for review without loosening the patient-only ownership checks).

### Languages and voice input

* **English / Tamil switch** — the auth pages, patient portal, admin console and
  AI chat include an English/Tamil toggle (top bar on signed-in pages,
  top-right on the login and register pages). The choice is saved in
  `localStorage` under `smarteye.language`, persists across reloads and updates
  `<html lang>`. The AI chat sends the active language to
  `POST /api/v1/assistant/chat` (`language: "en" | "ta"`) so Gemini replies in
  the selected language, and the built-in offline fallback answers exist in both
  languages. Screening output generated by the backend is translated at render
  time where Tamil strings are available; free-text reviewer notes remain as
  entered.
* **Voice-to-text in the AI chat** — the microphone button next to Send uses the
  browser's native Web Speech API (`SpeechRecognition` /
  `webkitSpeechRecognition`) in the active language (`en-IN` or `ta-IN`). No
  model is bundled: use Google Chrome or Microsoft Edge, allow microphone
  access and serve the app over HTTPS or `localhost`. Interim words update the
  textarea live, final text is appended to anything typed before dictation
  started, and unsupported browsers or denied permissions show an inline
  message instead.

---

## Running locally

Requirements: Python 3.12 and Node 18+. The backend connects to a PostgreSQL
database configured through `DATABASE_URL` in `backend/.env` — currently the
online **Neon PostgreSQL** database
(`postgresql+psycopg2://USER:PASSWORD@HOST.neon.tech/DB?sslmode=require&channel_binding=require`).
The tables are created automatically on backend startup, and the existing
SmartEye data has been copied there. To run fully offline, point
`DATABASE_URL` at a local PostgreSQL 18 instance
(`postgresql+psycopg2://smarteye:smarteye@127.0.0.1:5432/smarteye`).

```powershell
# Backend (http://127.0.0.1:8000) - restart after backend code changes
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Frontend (http://127.0.0.1:5173)
cd frontend
npm install
npm run dev
```

Backend dependencies are in `backend/requirements.txt` (`opencv-python-headless`,
`mediapipe`, `pymupdf`, `pillow`, `numpy`, `tensorflow-cpu`). The MediaPipe face
model lives at `backend/app/ai/assets/face_landmarker.task`.

Configuration (environment or `backend/.env`):

| Setting | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Neon PostgreSQL (online) | SQLAlchemy database URL; use `?sslmode=require&channel_binding=require` for Neon |
| `AI_MODEL_DIR` | `backend/app/ai/weights` | where `eye_classifier.keras` + `metadata.json` are loaded from |
| `AI_ACCEPT_THRESHOLD` | `0.90` | ACCEPT cut-off |
| `AI_REVIEW_THRESHOLD` | `0.60` | below this → REJECT |
| `AI_ALLOW_UNVERIFIED_ACCEPT` | `false` | allow demo heuristic to ACCEPT (not recommended) |
| `AI_BLUR_THRESHOLD` | `60.0` | minimum Laplacian variance |
| `AI_MIN_BRIGHTNESS` / `AI_MAX_BRIGHTNESS` | `45` / `210` | exposure window |
| `AI_EAR_OPEN_THRESHOLD` | `0.16` | minimum eye aspect ratio |
| `AI_BLINK_OPEN_THRESHOLD` | `0.55` | maximum blink blendshape score |
| `GEMINI_API_KEY` | — | Google AI Studio key for the SmartEye AI Assistant (backend only) |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Gemini model used by the assistant |
| `GEMINI_API_URL` | `…/v1beta/interactions` | Interactions API endpoint |
| `GEMINI_TIMEOUT_SECONDS` | `180` | upstream request timeout |
| `UPLOAD_DIR` | `backend/uploads` | where uploaded eye images are stored (set to a mounted disk path on hosts with ephemeral storage) |

---

## Deploying to Render

The repository contains a Render Blueprint (`render.yaml`) that creates:

* **`smarteye-api`** — Python web service (`rootDir: backend`) running
  `bash build.sh` (`pip install -r requirements.txt`, then swaps mediapipe's
  non-headless OpenCV for `opencv-python-headless` so it works without libGL)
  and starting `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
  Health check: `/health`.
* **`smarteye-web`** — static site (`rootDir: frontend`) running
  `npm ci && npm run build`, publishing `dist`, with an SPA rewrite
  (`/* → /index.html`).

Steps:

1. Push the repository to GitHub.
2. In Render: **New → Blueprint**, select the repository, and apply.
3. Fill in the secret/required environment variables when prompted:
   * `DATABASE_URL` on `smarteye-api` — your Neon PostgreSQL URL using
     `postgresql+psycopg2://...?sslmode=require` (tables are auto-created on first boot).
   * `GEMINI_API_KEY` on `smarteye-api` — optional, needed for AI chat.
   * `JWT_SECRET_KEY` is generated automatically by Render.
4. If Render assigns different service names/URLs, update:
   * `CORS_ORIGINS` on the backend (e.g. `https://smarteye-web.onrender.com`)
   * `VITE_API_BASE_URL` on the static site (currently `https://smarteye-backend-36bj.onrender.com/api/v1`, including `/api/v1`; also set in `frontend/.env.production`).
   `VITE_*` variables are baked in at build time — redeploy the static site after changing them.
5. Create an admin account from your machine (or a Render shell) once the database is reachable:
   `python scripts/create_admin.py --email admin@example.com --password "StrongPass123" --name "Administrator"`.

Notes for Render:

* The backend's local disk is **ephemeral** on free instances, so uploaded eye
  images disappear on redeploy/restart. Attach a Render Disk (paid) mounted at
  `/var/data` and set `UPLOAD_DIR=/var/data/uploads` to persist them.
* Free instances have 512 MB RAM; if the service is restarted for memory,
  upgrade to a paid instance type. `tensorflow-cpu` is only imported when a
  trained classifier is installed in `backend/app/ai/weights/`.
* Token revocation and login rate limiting are in-process memory, which is fine
  for a single instance.

---

## Training your own classifier

All training tooling lives in `ai-model/` and exports exactly the files the
backend loads. See `ai-model/datasets/README.md` and `ai-model/models/README.md`
for the data layout, artifact descriptions and honest limitations.

```powershell
cd ai-model
python -m pip install -r requirements.txt

# 1. Put labelled eye close-ups in datasets/processed/{normal,cataract,pterygium}/
#    or provide datasets/processed/manifest.csv with columns path,label.

# 2. Train (MobileNetV2 alpha 0.5, head + fine-tune, temperature fit, export)
python src\train.py --data-dir datasets\processed --epochs 20 --fine-tune-epochs 10

# 3. Optional: refit the calibration temperature on the validation split
python src\calibrate.py --split val

# 4. Evaluate on the held-out test split (never used for training or calibration)
python src\evaluate.py --split test

# 5. Try single images
python src\predict.py path\to\eye1.jpg --json

# 6. Install in the backend and restart it
Copy-Item models\eye_classifier.keras ..\backend\app\ai\weights\
Copy-Item models\metadata.json        ..\backend\app\ai\weights\
```

`train.py` writes `eye_classifier.keras`, `metadata.json`,
`dataset_split.json` (exact train/val/test file lists reused by `calibrate.py`
and `evaluate.py`) and `training_report.json`. Use `--weights none` to train
without downloading ImageNet weights, `--alpha 0.35` for a smaller backbone.
`notebooks/01–04` walk through exploration, preprocessing, training and
evaluation step by step.

Once the two files are in `backend/app/ai/weights/`, `model_loader.py` loads
the model lazily (and reloads when the files change by stamp). API responses
report `classifier.mode = "trained"`, `classifier.trained = true`, and the UI
replaces the amber “Demo heuristic” chip/notice with the trained-model chip.
Delete the two files to fall back to the demo heuristic.

---

## Honest limitations

* **Not clinically validated.** Metrics on a small self-collected dataset do not
  transfer to clinics, other cameras, lighting, skin tones or disease stages.
* **Only three coarse classes.** Glaucoma, diabetic retinopathy, infections,
  dry eye, foreign bodies and other conditions are out of scope; “Normal” does
  not rule them out. Out-of-scope / non-eye images are rejected by Stage 2.
* **Thresholds are starting points.** Tune the ACCEPT / REVIEW / REJECT cut-offs
  and quality thresholds on a labelled validation set with a clinician before
  any real-world use.
* **Eye close-ups only.** The classifier was designed for single-eye crops like
  the camera output; full-face photos and diagrams fail quality checks.
* **Multiple photos per patient** can leak between train and test splits unless
  you split by patient yourself (see `ai-model/datasets/README.md`).
* **The demo heuristic is not AI.** With no weights installed it only measures
  pupil haze and red-tissue fraction; its results are labelled as demo scores and
  are never auto-ACCEPTed.
