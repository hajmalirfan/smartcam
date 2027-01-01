"""Build the downloadable PDF report for a saved screening.

The PDF follows the structure of a preliminary ophthalmology examination report
(visual examination, findings, suspected condition, concerns, recommended
investigations, final preliminary summary), but every patient-specific value
comes from the stored screening record: the Stage-2 quality measurements, the
Stage-3 classifier probabilities and the Stage-4 decision. Condition-level
descriptions, concerns and investigation lists are general medical information
attached to the predicted class, never invented image findings.

Layout is produced with PyMuPDF's Story engine (HTML + CSS -> PDF), so no
extra dependency is required beyond the ``pymupdf`` package already used to
read PDF uploads.
"""

from __future__ import annotations

import html
import io
import shutil
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Any

import pymupdf

from app.ai.decision_engine import DECISION_LABELS
from app.core.config import get_settings
from app.models.screening import Screening
from app.models.user import User

REPORT_TITLE = "Ophthalmology Preliminary Eye Examination Report"
REPORT_SUBTITLE = "Automated image-based screening report - not a medical diagnosis"
LOGO_PATH = Path(__file__).resolve().parents[1] / "assets" / "logo-mark.png"
LOGO_FILE = "smarteye-logo.png"

CLASS_ORDER = ("normal", "cataract", "pterygium")

# General information about each class the classifier can output.  The label
# that is actually reported always comes from the screening record itself.
CLASS_CONTENT: dict[str, dict[str, Any]] = {
    "normal": {
        "label": "Normal",
        "description": (
            "No features suggesting cataract or pterygium were identified by the classifier "
            "in this image."
        ),
        "concerns": [
            "No condition-related concerns were flagged by this screening result.",
            "A normal screening result does not exclude other eye conditions.",
        ],
        "investigations": [
            "Routine comprehensive eye examination at least once a year, or sooner if your vision changes.",
            "Repeat the screening if you notice new eye symptoms.",
        ],
    },
    "cataract": {
        "label": "Cataract",
        "description": (
            "Features that may be consistent with cataract (clouding of the lens) were "
            "identified by the classifier."
        ),
        "concerns": [
            "Clouding of the lens can cause gradual blurring of vision, glare or halos around lights, and difficulty with night vision.",
            "If the finding is confirmed, vision may continue to decline without assessment.",
        ],
        "investigations": [
            "Slit-lamp examination of the lens.",
            "Visual acuity assessment.",
            "Dilated fundus (retinal) examination.",
            "Ophthalmologist evaluation for treatment options.",
        ],
    },
    "pterygium": {
        "label": "Pterygium",
        "description": (
            "Features that may be consistent with pterygium, a fibrovascular growth of the "
            "conjunctiva that can extend onto the cornea."
        ),
        "concerns": [
            "The growth may extend onto the cornea and affect vision if it approaches or covers the central visual axis.",
            "Surface irritation, redness or a foreign-body sensation may occur.",
            "Corneal distortion (astigmatism) may develop.",
        ],
        "investigations": [
            "Slit-lamp examination.",
            "Visual acuity assessment.",
            "Corneal topography.",
            "Assessment of lesion size and progression.",
            "Ophthalmologist evaluation for treatment.",
        ],
    },
}

MODE_LABELS = {
    "trained": "trained MobileNetV2 classifier",
    "heuristic_demo": "demonstration heuristic, not a trained model",
    "not_run": "classification skipped",
}

RISK_LABELS = {
    "low": "low risk",
    "high": "high risk",
    "review": "in review",
    "moderate": "moderate risk",
    "medium": "moderate risk",
    "severe": "high risk",
}

URGENT_CARE_NOTE = (
    "Seek urgent care if you have eye pain, sudden vision changes, flashes of light or "
    "severe redness."
)

DISCLAIMER = (
    "SmartEye is a screening aid, not a medical diagnosis. This report was generated "
    "automatically from the uploaded photograph using the image-quality checks and "
    "classifier named above. A confidence score describes the classifier's output and does "
    "not prove that an eye is healthy or diseased. An ophthalmologist should confirm any "
    "finding."
)

REPORT_CSS = """
body { font-family: sans-serif; font-size: 9.5pt; line-height: 1.42; color: #1c2b3a; }
h1 { font-size: 19pt; font-weight: bold; color: #0b1f3a; margin: 2pt 0 3pt 0; line-height: 1.2; }
p { margin: 0 0 6pt 0; }
.report-head { width: 100%; border-collapse: collapse; margin: 0 0 2pt 0; }
.report-head td { vertical-align: middle; padding: 0; }
.report-head td.logo { width: 52pt; padding-right: 10pt; }
.report-head td.logo img { width: 46pt; height: 46pt; border-radius: 10pt; }
.brand { font-size: 8pt; font-weight: bold; letter-spacing: 0.12em; text-transform: uppercase; color: #1463d6; margin: 0 0 4pt 0; }
.subtitle { font-size: 9.5pt; color: #5b6b7f; margin: 0 0 10pt 0; }
h2 { font-size: 12pt; font-weight: bold; color: #1463d6; margin: 14pt 0 5pt 0; page-break-after: avoid; }
.meta { width: 100%; border-collapse: collapse; margin: 0 0 10pt 0; }
.meta td { padding: 4pt 5pt; border-bottom: 0.5pt solid #e3e9f1; vertical-align: top; font-size: 9pt; }
.meta td.k { width: 74pt; font-size: 8pt; font-weight: bold; letter-spacing: 0.05em; text-transform: uppercase; color: #6b7a8f; }
.banner { width: 100%; border-collapse: collapse; margin: 0 0 10pt 0; }
.banner td { padding: 9pt 11pt; border-left: 3pt solid #1463d6; background: #f1f6fd; }
.banner-eyebrow { font-size: 8pt; font-weight: bold; letter-spacing: 0.1em; text-transform: uppercase; margin: 0 0 2pt 0; }
.banner-title { font-size: 13pt; font-weight: bold; margin: 0 0 2pt 0; }
.banner-text { font-size: 9pt; color: #3c4c61; }
.banner.accept td { border-left-color: #0b7a45; background: #f1fbf6; }
.banner.accept .banner-eyebrow, .banner.accept .banner-title { color: #0b7a45; }
.banner.review td { border-left-color: #d97706; background: #fff8eb; }
.banner.review .banner-eyebrow, .banner.review .banner-title { color: #92400e; }
.banner.reject td { border-left-color: #b42318; background: #fff5f4; }
.banner.reject .banner-eyebrow, .banner.reject .banner-title { color: #b42318; }
.photo-block { margin: 0 0 6pt 0; }
.photo-caption { font-size: 8pt; color: #6b7a8f; margin-top: 2pt; }
.lead { font-size: 9.5pt; }
.tbl-sep { margin-top: 7pt; }
.findings { width: 100%; border-collapse: collapse; margin: 2pt 0 7pt 0; }
.findings th { background: #eef4fc; color: #0b1f3a; text-align: left; padding: 5pt 6pt; border: 0.5pt solid #d5deea; font-size: 8.5pt; }
.findings td { padding: 5pt 6pt; border: 0.5pt solid #d5deea; vertical-align: top; font-size: 9pt; }
.findings td.param { font-weight: bold; color: #0b1f3a; }
.findings tr.group td { background: #f6f9fd; font-size: 8pt; font-weight: bold; letter-spacing: 0.06em; text-transform: uppercase; color: #33506f; }
.muted { font-size: 8.5pt; color: #6b7a8f; }
.pass { color: #0b7a45; font-weight: bold; font-size: 8.5pt; }
.fail { color: #b42318; font-weight: bold; font-size: 8.5pt; }
.neutral { color: #33506f; font-weight: bold; font-size: 8.5pt; }
.provenance { font-size: 8pt; color: #6b7a8f; margin: 2pt 0 6pt 0; }
.warn { background: #fff8eb; border-left: 2.5pt solid #d97706; padding: 6pt 8pt; margin: 4pt 0 6pt 0; color: #7c4a03; font-size: 8.8pt; }
.impression-title { font-size: 11.5pt; font-weight: bold; color: #0b1f3a; margin: 0 0 4pt 0; }
.callout { background: #f5f9ff; border: 0.5pt solid #d5e3f7; padding: 7pt 9pt; margin: 4pt 0 6pt 0; }
.callout-title { font-size: 8pt; font-weight: bold; letter-spacing: 0.06em; text-transform: uppercase; color: #1463d6; margin: 0 0 3pt 0; }
.callout p { margin: 0; font-size: 9pt; color: #1c2b3a; }
.bullets { margin: 2pt 0 6pt 14pt; padding: 0; }
.bullets li { margin: 0 0 3pt 0; font-size: 9.2pt; }
.summary { width: 100%; border-collapse: collapse; margin: 2pt 0 4pt 0; page-break-inside: avoid; }
.summary td { padding: 5pt 6pt; border: 0.5pt solid #d5deea; vertical-align: top; font-size: 9pt; }
.summary td.k { width: 112pt; background: #f6f9fd; font-weight: bold; color: #0b1f3a; font-size: 8.6pt; }
.disclaimer { background: #f6f8fb; border: 0.5pt solid #dde5ef; padding: 7pt 9pt; margin-top: 8pt; font-size: 8pt; line-height: 1.45; color: #4a5a6e; }
.disclaimer strong { color: #1c2b3a; }
"""


def _esc(value: Any) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def _pct(value: float | None) -> str:
    if value is None:
        return "n/a"
    return f"{round(float(value) * 100)}%"


def _number(value: Any) -> str:
    """Format thresholds without trailing zeros (60.0 -> 60, 0.16 -> 0.16)."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return str(value)
    if number.is_integer():
        return str(int(number))
    return f"{number:g}"


def _format_datetime(value: datetime | None) -> str:
    if value is None:
        return "Not recorded"
    zone = ""
    offset = value.utcoffset()
    if offset is not None:
        total = int(offset.total_seconds())
        sign = "+" if total >= 0 else "-"
        total = abs(total)
        zone = f" (UTC{sign}{total // 3600:02d}:{(total % 3600) // 60:02d})"
    hour = value.strftime("%I:%M %p").lstrip("0")
    return f"{value.day} {value.strftime('%B %Y')}, {hour}{zone}"


def _format_check_value(check: dict[str, Any]) -> str:
    """Human-readable measurement for one quality check (mirrors the web UI)."""
    key = check.get("key")
    value = check.get("value")
    threshold = check.get("threshold")
    try:
        if key == "blur":
            return f"Sharpness score {float(value):.1f} (minimum {_number(threshold)})"
        if key == "brightness" and isinstance(threshold, (list, tuple)) and len(threshold) >= 2:
            return (
                f"Brightness {float(value):.0f} / 255 "
                f"(target {_number(threshold[0])}-{_number(threshold[1])})"
            )
        if key == "eye_detected":
            count = int(float(value or 0))
            return f"{count} {'eye' if count == 1 else 'eyes'} detected (minimum {_number(threshold)})"
        if key == "eye_open":
            return f"Eye openness (EAR) {float(value):.2f} (minimum {_number(threshold)})"
    except (TypeError, ValueError):
        pass
    if value is None:
        return ""
    return str(value)


def _probabilities(screening: Screening) -> dict[str, float]:
    values: dict[str, float] = {}
    for prediction in screening.predictions or []:
        try:
            values[prediction.label] = max(0.0, float(prediction.probability))
        except (TypeError, ValueError):
            continue
    return values


def _prepare_image(
    image_path: Path | None,
    content_type: str | None,
    workdir: str,
) -> tuple[str, int, int] | None:
    """Write a web-friendly copy of the stored eye photo into ``workdir``.

    PDF uploads are represented by a rendering of their first page.  Returns
    ``(filename, width_px, height_px)`` or ``None`` when the image is missing
    or cannot be decoded.
    """
    if image_path is None or not image_path.is_file():
        return None
    try:
        data = image_path.read_bytes()
    except OSError:
        return None
    if not data:
        return None

    try:
        if content_type == "application/pdf" or data[:4] == b"%PDF":
            document = pymupdf.open(stream=data, filetype="pdf")
            try:
                if document.page_count == 0:
                    return None
                pixmap = document[0].get_pixmap(dpi=110)
                data = pixmap.tobytes("png")
            finally:
                document.close()
            # Uploaded PDF pages usually carry wide white margins around the
            # photo: crop them so the report shows the eye image itself.
            from PIL import Image

            with Image.open(io.BytesIO(data)) as page_image:
                image = page_image.convert("RGB")
            mask = image.convert("L").point(lambda level: 255 if level < 242 else 0)
            bbox = mask.getbbox()
            if bbox:
                padding = 8
                image = image.crop(
                    (
                        max(0, bbox[0] - padding),
                        max(0, bbox[1] - padding),
                        min(image.width, bbox[2] + padding),
                        min(image.height, bbox[3] + padding),
                    )
                )
            width, height = image.size
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=85, optimize=True)
            data = buffer.getvalue()
            filename = "eye-photo.jpg"
        else:
            from PIL import Image

            with Image.open(io.BytesIO(data)) as source:
                if source.mode in ("RGBA", "LA", "P"):
                    rgba = source.convert("RGBA")
                    background = Image.new("RGB", rgba.size, (255, 255, 255))
                    background.paste(rgba, mask=rgba.split()[-1])
                    image = background
                else:
                    image = source.convert("RGB")
                image.thumbnail((1000, 1000))
                width, height = image.size
                buffer = io.BytesIO()
                image.save(buffer, format="JPEG", quality=85, optimize=True)
                data = buffer.getvalue()
            filename = "eye-photo.jpg"
    except Exception:
        return None

    (Path(workdir) / filename).write_bytes(data)
    return filename, int(width), int(height)


def _bullets(items: list[str]) -> str:
    return '<ul class="bullets">' + "".join(f"<li>{item}</li>" for item in items) + "</ul>"


def _build_findings_rows(
    *,
    checks: list[dict[str, Any]],
    has_classification: bool,
    predicted_label: str,
    predicted_class: str | None,
    probabilities: dict[str, float],
    confidence: float | None,
    decision: str,
    decision_label: str,
    review_pct: int,
    accept_pct: int,
) -> tuple[str, str]:
    quality_rows: list[str] = []
    classification_rows: list[str] = []

    if checks:
        quality_rows.append(
            '<tr class="group"><td colspan="3">Image quality assessment</td></tr>'
        )
        ordered = sorted(
            checks,
            key=lambda c: (
                ["blur", "brightness", "eye_detected", "eye_open"].index(c.get("key"))
                if c.get("key") in ("blur", "brightness", "eye_detected", "eye_open")
                else 99
            ),
        )
        for check in ordered:
            passed = bool(check.get("passed"))
            value = _format_check_value(check)
            message = str(check.get("message") or "")
            observation = f"<strong>{_esc(value)}</strong>"
            if message:
                observation += f'<br/><span class="muted">{_esc(message)}</span>'
            quality_rows.append(
                "<tr>"
                f'<td class="param">{_esc(check.get("label") or check.get("key") or "Check")}</td>'
                f"<td>{observation}</td>"
                f'<td class="{"pass" if passed else "fail"}">{"PASSED" if passed else "FAILED"}</td>'
                "</tr>"
            )

    classification_rows.append(
        '<tr class="group"><td colspan="3">AI classification</td></tr>'
    )
    if has_classification and confidence is not None:
        band = (
            "Accepted"
            if decision == "accept"
            else ("Review band" if decision == "review" else "Below threshold")
        )
        classification_rows.append(
            "<tr>"
            '<td class="param">Predicted class</td>'
            f"<td><strong>{_esc(predicted_label)}</strong></td>"
            f'<td class="{"pass" if decision == "accept" else "neutral"}">{_pct(confidence)} confidence</td>'
            "</tr>"
        )
        for key in CLASS_ORDER:
            if key not in probabilities:
                continue
            label = CLASS_CONTENT[key]["label"]
            tag = "Highest" if key == predicted_class else ""
            classification_rows.append(
                "<tr>"
                f'<td class="param">Class probability - {_esc(label)}</td>'
                f"<td>{_pct(probabilities[key])}</td>"
                f'<td class="muted">{tag}</td>'
                "</tr>"
            )
        classification_rows.append(
            "<tr>"
            '<td class="param">Decision</td>'
            f"<td><strong>{_esc(decision_label)}</strong> ({_esc(band)})</td>"
            f'<td class="muted">Reject &lt; {review_pct}% &middot; Review {review_pct}-{accept_pct}% &middot; Accept &ge; {accept_pct}%</td>'
            "</tr>"
        )
    else:
        classification_rows.append(
            "<tr>"
            '<td class="param">Status</td>'
            "<td>Not run - the photograph did not pass every image-quality check, so no class "
            "probabilities or confidence score were produced.</td>"
            '<td class="fail">NOT RUN</td>'
            "</tr>"
        )
    return "".join(quality_rows), "".join(classification_rows)


def _review_status_text(screening: Screening) -> str:
    status = screening.review_status or "not_required"
    if status == "pending":
        return "Pending specialist review - the image is in the review queue."
    if status == "completed":
        text = "Specialist review completed"
        if screening.reviewed_at is not None:
            text += f" on {_format_datetime(screening.reviewed_at)}"
        if screening.review_note:
            text += f". Reviewer note: {screening.review_note}"
        return text + "."
    return "Not required for this result."


def _build_blocks(
    screening: Screening,
    patient: User | None,
    *,
    image_file: str | None,
    image_dims: tuple[int, int] | None,
) -> list[str]:
    e = _esc
    settings = get_settings()
    review_pct = round(float(settings.ai_review_threshold) * 100)
    accept_pct = round(float(settings.ai_accept_threshold) * 100)

    quality: dict[str, Any] = screening.quality or {}
    quality_passed = bool(quality.get("passed"))
    checks = [c for c in (quality.get("checks") or []) if isinstance(c, dict)]
    failed_checks = [c for c in checks if not c.get("passed")]
    probabilities = _probabilities(screening)

    decision = (screening.decision or "").lower()
    decision_label = DECISION_LABELS.get(decision, decision.upper() or "UNKNOWN")

    predicted_key = screening.predicted_class
    class_info = CLASS_CONTENT.get(predicted_key or "")
    confidence = None if screening.confidence is None else float(screening.confidence)
    has_classification = bool(class_info and confidence is not None and probabilities)
    predicted_label = (
        class_info["label"]
        if class_info
        else (predicted_key or "Unknown").replace("_", " ").title()
    )

    classifier_mode = screening.classifier_mode or "not_run"
    mode_label = MODE_LABELS.get(classifier_mode, classifier_mode.replace("_", " "))
    is_demo = classifier_mode == "heuristic_demo"
    classifier_name = screening.model_name or "Not run"
    classifier_version = screening.model_version or "-"
    version_text = (
        "" if classifier_version in ("", "-") else f", version {e(classifier_version)}"
    )

    image = screening.image
    source_label = "Camera photo" if image is not None and image.source == "camera" else "File upload"
    image_name = image.original_filename if image is not None else "Not recorded"
    file_kb = round((image.file_size if image is not None else 0) / 1024) or 0
    width_px = quality.get("width") or (image_dims[0] if image_dims else 0)
    height_px = quality.get("height") or (image_dims[1] if image_dims else 0)

    patient_name = (patient.full_name if patient is not None else None) or "Not provided"
    patient_email = patient.email if patient is not None else "Not available"
    patient_id = patient.id if patient is not None else "n/a"

    # ------------------------------------------------------------------ banner
    if decision == "accept" and screening.review_status == "completed":
        banner_title = "Screening accepted after specialist review"
        banner_text = (
            f"A specialist reviewer confirmed the preliminary result for this image. "
            f"Predicted class: {predicted_label}."
        )
    elif decision == "accept":
        banner_title = "Screening accepted"
        banner_text = (
            f"The classifier result met the automatic acceptance threshold "
            f"({_pct(confidence)} confidence; threshold {accept_pct}%). A report has been "
            f"saved to the patient's account."
        )
    elif decision == "review":
        banner_title = "Referred for specialist review"
        banner_text = (
            "The result is not certain enough to be final on its own. The image has been placed "
            "in the specialist review queue for a trained reviewer."
        )
    elif not quality_passed:
        banner_title = "Not accepted - image quality insufficient"
        banner_text = (
            "The photograph did not pass the automated image-quality checks, so no AI "
            "classification was produced. A retake is required."
        )
    elif has_classification:
        banner_title = "Not accepted - confidence too low"
        banner_text = (
            f"The classifier's top output was {predicted_label} at {_pct(confidence)} confidence, "
            f"below the minimum {review_pct}% required for a preliminary result."
        )
    else:
        banner_title = "Not accepted - analysis unavailable"
        banner_text = "No reliable screening result could be produced from this photograph."

    banner = (
        f'<table class="banner {e(decision)}"><tr><td>'
        f'<div class="banner-eyebrow">Decision &middot; {e(decision_label)}</div>'
        f'<div class="banner-title">{e(banner_title)}</div>'
        f'<div class="banner-text">{e(banner_text)}</div>'
        "</td></tr></table>"
    )

    # -------------------------------------------------------------------- photo
    photo = ""
    if image_file:
        dims_text = f", {width_px} x {height_px} px" if width_px and height_px else ""
        width_css = 132 if (image_dims and image_dims[1] > image_dims[0] * 1.15) else 190
        photo = (
            '<div class="photo-block">'
            f'<img src="{e(image_file)}" style="width: {width_css}px;" />'
            f'<div class="photo-caption">Uploaded photograph: {e(image_name)} '
            f"({e(source_label.lower())}{dims_text})</div>"
            "</div>"
        )

    # ------------------------------------------------------- 1. visual exam
    visual_parts: list[str] = []
    if checks:
        if quality_passed:
            visual_parts.append(
                f'<p class="lead">All {len(checks)} automated image-quality checks passed '
                f"(sharpness, brightness, eye detection and eye-openness). The photograph is "
                f"{width_px} x {height_px} px.</p>"
            )
        else:
            failed_bits = "; ".join(
                f'{e(c.get("label") or c.get("key"))} - '
                f'{e(str(c.get("message") or "check failed").rstrip("."))}'
                for c in failed_checks
            )
            visual_parts.append(
                f'<p class="lead">{len(failed_checks)} of {len(checks)} automated image-quality '
                f"checks failed: {failed_bits}. The photograph is {width_px} x {height_px} px.</p>"
            )
    else:
        visual_parts.append(
            '<p class="lead">Automated image-quality measurements are not available for this '
            "record.</p>"
        )

    if has_classification and class_info:
        eyes_found = int(quality.get("eyes_found") or 0)
        eye_note = (
            " Two eyes were detected in the photograph; the score is the average of the "
            "detected eye regions."
            if eyes_found > 1
            else ""
        )
        prob_bits = ", ".join(
            f"{e(CLASS_CONTENT[key]['label'])} {_pct(probabilities.get(key, 0.0))}"
            for key in CLASS_ORDER
        )
        visual_parts.append(
            f"<p>The eye region was analysed by the <strong>{e(classifier_name)}</strong>"
            f"{version_text} ({e(mode_label)}). The top prediction is "
            f"<strong>{e(predicted_label)}</strong> with <strong>{_pct(confidence)}</strong> "
            f"confidence. Class probabilities: {e(prob_bits)}.{e(eye_note)}</p>"
        )
        visual_parts.append(f"<p>{e(class_info['description'])}</p>")
        if is_demo and screening.classifier_note:
            visual_parts.append(
                f'<p class="warn"><strong>Classifier note:</strong> {e(screening.classifier_note)}</p>'
            )
    elif not quality_passed:
        visual_parts.append(
            "<p>No AI classification was produced because the photograph did not pass the "
            "quality checks. No visual finding is reported from this image.</p>"
        )
    else:
        visual_parts.append("<p>No classification result is available for this screening.</p>")

    # ------------------------------------------------- 2. clinical findings
    findings_head = (
        "<thead><tr><th>Parameter</th><th>Observation</th><th>Result</th></tr></thead>"
    )
    quality_rows, classification_rows = _build_findings_rows(
        checks=checks,
        has_classification=has_classification,
        predicted_label=predicted_label,
        predicted_class=predicted_key,
        probabilities=probabilities,
        confidence=confidence,
        decision=decision,
        decision_label=decision_label,
        review_pct=review_pct,
        accept_pct=accept_pct,
    )
    provenance_bits = [
        f"Quality method: {e(quality.get('method') or 'not recorded')}",
        f"Classifier: {e(classifier_name)}"
        + ("" if classifier_version in ("", "-") else f" v{e(classifier_version)}")
        + f" ({e(mode_label)})",
    ]
    if image is not None:
        provenance_bits.append(f"Image source: {e(source_label)} ({e(image_name)})")
    provenance = f'<p class="provenance">{" &middot; ".join(provenance_bits)}</p>'

    findings_heading = "<h2>2. Clinical findings (measured analysis parameters)</h2>"
    quality_table = (
        f'<table class="findings">{findings_head}<tbody>{quality_rows}</tbody></table>'
    )
    classification_table = (
        '<div class="tbl-sep">'
        f'<table class="findings">{findings_head}<tbody>{classification_rows}</tbody></table>'
        "</div>"
    )

    # ------------------------------------------------ 3. suspected condition
    if not has_classification:
        suspected_title = "Not assessed - image quality insufficient"
        suspected_body = (
            "<p>No suspected condition can be reported because the photograph did not pass "
            "the automated quality checks and no classification was produced.</p>"
            "<p>Retake the photograph following the capture guidance so the eye can be "
            "assessed.</p>"
        )
    elif decision == "reject":
        suspected_title = "Uncertain - no reliable preliminary impression"
        suspected_body = (
            f"<p>The classifier's top output was <strong>{e(predicted_label)}</strong> at "
            f"{_pct(confidence)} confidence, below the minimum {review_pct}% required for a "
            "preliminary result. This is not a suspected diagnosis.</p>"
            "<p>Retake the photo in good, even lighting with the eye filling the guide, or "
            "upload a clearer image.</p>"
        )
    else:
        suspected_title = f"Possible finding: {predicted_label}"
        review_note = (
            " The result is uncertain and is awaiting specialist review."
            if decision == "review"
            else ""
        )
        suspected_body = (
            f"<p><strong>{e(predicted_label)}</strong> - {e(class_info['description'])}"
            f"{e(review_note)}</p>"
            f'<p class="muted">Basis: classifier output for this image - {e(predicted_label)} '
            f"{_pct(confidence)} confidence (decision: {e(decision_label)}).</p>"
            "<p>This is an automated screening impression, not a clinical diagnosis. An "
            "ophthalmologist must confirm the finding and distinguish it from other corneal "
            "or conjunctival conditions.</p>"
        )
        if is_demo:
            suspected_body += (
                '<p class="warn">This result was produced by a demonstration heuristic rather '
                "than a trained MobileNetV2 model. It must not be used for clinical decisions.</p>"
            )

    # --------------------------------------------------- 4. potential concerns
    if not checks or not quality_passed or not has_classification:
        concerns = [
            "No image-based concerns can be assessed from this photograph because it did not "
            "produce a reliable classification.",
            "Persistent eye symptoms should still be assessed by an eye care professional.",
        ]
    elif decision == "reject":
        concerns = [
            "The image did not produce a reliable result, so no condition-specific concerns are listed.",
            "Persistent eye symptoms should still be assessed by an eye care professional.",
        ]
    else:
        concerns = []
        if decision == "review":
            concerns.append(
                "The screening result is uncertain and is awaiting specialist review. The points "
                "below are general information about the tentative screening impression, not "
                "confirmed findings."
            )
        if is_demo:
            concerns.append(
                "This image was scored by a demonstration heuristic; the points below describe "
                "the predicted condition in general and are not image-specific findings."
            )
        concerns.extend(class_info["concerns"])
    concerns_html = _bullets([e(item) for item in concerns])

    # ------------------------------------------ 5. recommended investigations
    recommendation = (screening.recommendation or "").strip()
    recommendation_box = ""
    if recommendation:
        recommendation_box = (
            '<div class="callout"><div class="callout-title">SmartEye recommendation</div>'
            f"<p>{e(recommendation)}</p></div>"
        )

    investigations: list[str] = []
    if not has_classification or decision == "reject":
        investigations.append(
            "Retake the photograph following the capture guidance: sharp focus, even lighting, "
            "eye open, one eye filling the guide."
        )
        investigations.append(
            "Upload a clearer close-up, or consult an eye care professional if you have eye "
            "symptoms or concerns."
        )
    else:
        if decision == "review":
            investigations.append(
                "Specialist review of this uploaded image (pending in the review queue)."
            )
        investigations.extend(class_info["investigations"])
    investigations_html = _bullets([e(item) for item in investigations])

    # ---------------------------------------------- 6. final preliminary report
    if has_classification and decision != "reject":
        summary_condition = f"{predicted_label} (automated screening impression)"
    elif has_classification:
        summary_condition = (
            f"Uncertain - top classifier output {predicted_label} at {_pct(confidence)} "
            f"(below the {review_pct}% minimum)"
        )
    else:
        summary_condition = "Not assessed - image quality insufficient"

    if has_classification:
        parts = [
            f"{_pct(confidence)} - {classifier_name}"
            + ("" if classifier_version in ("", "-") else f" v{classifier_version}")
            + f" ({mode_label})"
        ]
        eyes_found = int(quality.get("eyes_found") or 0)
        if eyes_found:
            parts.append(f"{eyes_found} {'eye' if eyes_found == 1 else 'eyes'} detected")
        summary_confidence = "; ".join(parts)
        if classifier_mode == "heuristic_demo":
            summary_confidence += (
                ". Demonstration heuristic output; not a clinically validated probability."
            )
        elif classifier_mode == "trained":
            summary_confidence += ". Classifier output; not a clinically validated probability."
    else:
        summary_confidence = "Not available - classification was not run."

    report = screening.report
    if report is not None:
        risk = RISK_LABELS.get(str(report.risk_level or "").lower(), report.risk_level or "n/a")
        saved_report = f"{report.title} (report record #{report.id}; status: {risk})"
    else:
        saved_report = "No report record was created for this screening."

    summary_row = (
        f'<tr><td class="k">Suspected condition</td><td>{e(summary_condition)}</td></tr>'
        f'<tr><td class="k">Confidence</td><td>{e(summary_confidence)}</td></tr>'
        '<tr><td class="k">Severity</td><td>Not graded - an image-based screening cannot measure '
        "lesion size or grade severity.</td></tr>"
        f'<tr><td class="k">Review status</td><td>{e(_review_status_text(screening))}</td></tr>'
        f'<tr><td class="k">Recommendation</td><td>{e(recommendation or (report.recommendation if report else "") or "Not recorded")}</td></tr>'
        f'<tr><td class="k">Report record</td><td>{e(saved_report)}</td></tr>'
        f'<tr><td class="k">Decision</td><td>{e(decision_label)}</td></tr>'
    )

    # ------------------------------------------------------------------ assemble
    meta = (
        '<table class="meta">'
        f'<tr><td class="k">Patient</td><td>{e(patient_name)} ({e(patient_email)}) '
        f"&middot; Patient ID {e(patient_id)}</td></tr>"
        f'<tr><td class="k">Screening</td><td>#{e(screening.id)} &middot; {e(_format_datetime(screening.created_at))}</td></tr>'
        f'<tr><td class="k">Image</td><td>{e(image_name)} &middot; {e(source_label)} &middot; '
        f"{file_kb} KB &middot; {width_px} x {height_px} px</td></tr>"
        f'<tr><td class="k">Classifier</td><td>{e(classifier_name)}'
        f'{version_text} &middot; {e(mode_label)}</td></tr>'
        "</table>"
    )

    # The report is assembled as a list of blocks so the PDF layout can keep
    # every table and section heading on the same page and start a new page
    # whenever the next block would not fit.
    blocks: list[str] = [
        '<table class="report-head"><tr>'
        f'<td class="logo"><img src="{LOGO_FILE}" /></td>'
        "<td>"
        '<div class="brand">SmartEye - AI Eye Screening</div>'
        f"<h1>{e(REPORT_TITLE)}</h1>"
        f'<p class="subtitle">{e(REPORT_SUBTITLE)}</p>'
        "</td></tr></table>"
        f"{meta}"
        f"{banner}"
    ]
    if photo:
        blocks.append(photo)
    blocks.append(
        "<h2>1. Visual examination (image-based assessment)</h2>"
        + "".join(visual_parts)
    )
    if quality_rows:
        blocks.append(findings_heading + quality_table)
        blocks.append(classification_table + provenance)
    else:
        blocks.append(findings_heading + classification_table + provenance)
    blocks.extend(
        [
            "<h2>3. Suspected condition</h2>"
            + f'<p class="impression-title">{e(suspected_title)}</p>'
            + suspected_body,
            "<h2>4. Potential concerns</h2>" + concerns_html,
            "<h2>5. Recommended investigations and next steps</h2>"
            + recommendation_box
            + investigations_html
            + f'<p class="muted">{e(URGENT_CARE_NOTE)}</p>',
            "<h2>6. Final preliminary report</h2>"
            + f'<table class="summary">{summary_row}</table>'
            + f'<div class="disclaimer"><strong>Important:</strong> {e(DISCLAIMER)}</div>',
        ]
    )
    return blocks


def _stamp_footer(document: pymupdf.Document, screening_id: int) -> None:
    total = document.page_count
    left = "SmartEye  |  Ophthalmology Preliminary Eye Examination Report  |  Not a medical diagnosis"
    color = (0.42, 0.48, 0.56)
    for index, page in enumerate(document, start=1):
        width = page.rect.width
        y = page.rect.height - 26
        page.draw_line(
            pymupdf.Point(42, y - 11),
            pymupdf.Point(width - 42, y - 11),
            color=(0.85, 0.89, 0.94),
            width=0.5,
        )
        page.insert_text(
            (42, y), left, fontsize=7.5, fontname="helv", color=color
        )
        right = f"Screening #{screening_id}  |  Page {index} of {total}"
        right_width = pymupdf.get_text_length(right, fontname="helv", fontsize=7.5)
        page.insert_text(
            (width - 42 - right_width, y), right, fontsize=7.5, fontname="helv", color=color
        )


def _render_blocks(
    writer: pymupdf.DocumentWriter,
    blocks: list[str],
    archive: pymupdf.Archive,
    mediabox: pymupdf.Rect,
    content: pymupdf.Rect,
) -> None:
    """Lay out report blocks on pages, keeping each block on one page.

    MuPDF's Story flow splits tables and leaves headings at the bottom of a
    page.  Each block is measured first; blocks are then placed top-to-bottom
    and a new page is started whenever the next block would not fit.
    """
    measured: list[tuple[str, float, bool]] = []
    for block in blocks:
        probe = pymupdf.Story(block, user_css=REPORT_CSS, archive=archive)
        more, filled = probe.place(
            pymupdf.Rect(0, 0, content.width, 10000)
        )
        height = float(filled[3]) if filled else 0.0
        measured.append((block, height, bool(more)))

    pages: list[list[tuple[str, float]] | str] = []
    current: list[tuple[str, float]] = []
    cursor = content.y0
    for block, height, overflowed_probe in measured:
        if overflowed_probe or height > content.height:
            # Too tall for one page: let Story flow it across pages on its own.
            if current:
                pages.append(current)
                current = []
            pages.append(block)
            cursor = content.y0
            continue
        if current and cursor + height > content.y1 + 0.25:
            pages.append(current)
            current = []
            cursor = content.y0
        current.append((block, cursor))
        cursor += height
    if current:
        pages.append(current)

    for page_spec in pages:
        if isinstance(page_spec, str):
            story = pymupdf.Story(page_spec, user_css=REPORT_CSS, archive=archive)
            more = True
            while more:
                device = writer.begin_page(mediabox)
                more, _ = story.place(content)
                story.draw(device)
                writer.end_page()
            continue

        device = writer.begin_page(mediabox)
        for block, top in page_spec:
            story = pymupdf.Story(block, user_css=REPORT_CSS, archive=archive)
            story.place(pymupdf.Rect(content.x0, top, content.x1, content.y1))
            story.draw(device)
        writer.end_page()


def build_screening_report_pdf(
    screening: Screening,
    patient: User | None = None,
    *,
    image_path: Path | None = None,
) -> bytes:
    """Render the PDF report bytes for one stored screening.

    ``screening`` must be loaded with its ``image``, ``report`` and
    ``predictions`` relationships.  ``image_path`` is the stored eye photo on
    disk (optional); when it cannot be read the report is still produced.
    """
    content_type = screening.image.content_type if screening.image is not None else None

    with tempfile.TemporaryDirectory(prefix="smarteye-report-") as workdir:
        prepared = _prepare_image(image_path, content_type, workdir)
        image_file = prepared[0] if prepared else None
        image_dims = (prepared[1], prepared[2]) if prepared else None
        if LOGO_PATH.is_file():
            shutil.copyfile(LOGO_PATH, Path(workdir) / LOGO_FILE)

        blocks = _build_blocks(
            screening,
            patient,
            image_file=image_file,
            image_dims=image_dims,
        )

        buffer = io.BytesIO()
        writer = pymupdf.DocumentWriter(buffer)
        archive = pymupdf.Archive(workdir)
        mediabox = pymupdf.paper_rect("a4")
        # Leave room for the footer stamped after layout.
        content = mediabox + (42, 44, -42, -54)
        _render_blocks(writer, blocks, archive, mediabox, content)
        writer.close()

    pdf_bytes = buffer.getvalue()
    document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        _stamp_footer(document, screening.id)
        return document.tobytes(garbage=3, deflate=True)
    finally:
        document.close()
