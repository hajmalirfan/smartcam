import { Link } from 'react-router-dom'
import {
  AlertIcon,
  CameraIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  DocumentIcon,
  InfoIcon,
  ShieldIcon,
  UploadIcon,
} from '../common/icons'
import { useI18n } from '../../i18n/LanguageContext'
import ImagePreview from './ImagePreview'

const CLASS_ORDER = ['normal', 'cataract', 'pterygium']
const CLASS_LABELS = {
  normal: 'Normal',
  cataract: 'Cataract',
  pterygium: 'Pterygium',
}
const CLASS_DESCRIPTIONS = {
  normal: 'No features suggesting cataract or pterygium were found in this image.',
  cataract: 'Features that may be consistent with cataract (clouding of the lens) were found.',
  pterygium:
    'Features that may be consistent with pterygium (a growth on the surface of the eye) were found.',
}
const CHECK_KEYS = ['blur', 'brightness', 'eye_detected', 'eye_open']
const REPORT_BADGES = {
  low: { label: 'Low risk', className: 'badge--green' },
  high: { label: 'High risk', className: 'badge--red' },
  review: { label: 'In review', className: 'badge--amber' },
}

function toPercent(value) {
  return Math.round((Number(value) || 0) * 100)
}

function formatCheckValue(check, t) {
  const value = check?.value
  const threshold = check?.threshold
  if (check?.key === 'blur') {
    return t('Sharpness score {value} (minimum {threshold})', {
      value: Number(value).toFixed(1),
      threshold,
    })
  }
  if (check?.key === 'brightness' && Array.isArray(threshold)) {
    return t('Brightness {value} / 255 (target {min}–{max})', {
      value: Number(value).toFixed(0),
      min: threshold[0],
      max: threshold[1],
    })
  }
  if (check?.key === 'eye_detected') {
    const count = Number(value) || 0
    return t(count === 1 ? '{count} eye detected' : '{count} eyes detected', { count })
  }
  if (check?.key === 'eye_open') {
    return t('Eye openness {value} (minimum {threshold})', {
      value: Number(value).toFixed(2),
      threshold,
    })
  }
  return value === null || value === undefined ? '' : String(value)
}

function heroFor(result) {
  const qualityFailed = result.quality && !result.quality.passed
  if (result.decision === 'accept') {
    return {
      icon: CheckCircleIcon,
      title: 'Screening accepted',
      text: 'The classifier is highly confident in this result. A report has been saved to your account.',
    }
  }
  if (result.decision === 'review') {
    return {
      icon: ClockIcon,
      title: 'Sent for specialist review',
      text: 'The result is not certain enough to be final on its own. A trained reviewer will check this image and your report will be updated.',
    }
  }
  if (qualityFailed) {
    return {
      icon: AlertIcon,
      title: 'Photo could not be analysed',
      text: 'The image did not pass the quality checks, so no AI result was produced. Follow the guidance below and try again.',
    }
  }
  return {
    icon: AlertIcon,
    title: 'Result inconclusive',
    text: 'The classifier could not reach a reliable confidence for this image. No final result was issued.',
  }
}

/**
 * Renders the full result of the 4-stage screening pipeline:
 * decision, class probabilities, quality checklist, guidance and report state.
 */
export default function ScreeningResult({
  result,
  file,
  previewUrl,
  source,
  onUploadAnother,
  onRetake,
  onDownloadReport,
  downloadingReport = false,
}) {
  const { t, bt } = useI18n()
  const quality = result.quality || { checks: [] }
  const checks = Array.isArray(quality.checks) ? quality.checks : []
  const orderedChecks = [
    ...CHECK_KEYS.map((key) => checks.find((check) => check.key === key)).filter(Boolean),
    ...checks.filter((check) => !CHECK_KEYS.includes(check.key)),
  ]
  const passedCount = orderedChecks.filter((check) => check.passed).length
  const hero = heroFor(result)
  const HeroIcon = hero.icon

  const classifier = result.classifier || {}
  const hasClassification = Boolean(result.predicted_class && result.confidence !== null && result.confidence !== undefined)
  const thresholds = result.thresholds || { accept: 0.9, review: 0.6 }
  const rejectEdge = Math.round(thresholds.review * 100)
  const acceptEdge = Math.round(thresholds.accept * 100)
  const confidencePercent = hasClassification ? toPercent(result.confidence) : null
  const predictedLabel = bt(
    result.predicted_class_label || CLASS_LABELS[result.predicted_class] || 'Unknown',
  )

  const probabilities = CLASS_ORDER.map((key) => ({
    key,
    label: t(CLASS_LABELS[key]),
    value: Math.max(0, Number(result.probabilities?.[key]) || 0),
  })).sort((a, b) => b.value - a.value)
  const topProbability = probabilities[0]?.value || 0

  const demoMode = classifier.mode === 'heuristic_demo'
  const classifierChip = demoMode
    ? { label: 'Demo heuristic', className: 'is-demo' }
    : classifier.trained
      ? { label: 'Trained model', className: 'is-trained' }
      : null

  const report = result.report
  const reportBadge = report ? REPORT_BADGES[String(report.risk_level || '').toLowerCase()] : null
  const classificationTitle =
    result.decision === 'accept'
      ? 'Screening classification'
      : result.decision === 'review'
        ? 'Preliminary classification'
        : 'AI classification (not final)'

  return (
    <section
      className={`screening-result screening-result--${result.decision}`}
      aria-live="polite"
      aria-label={t('Eye screening result')}
    >
      <header className="screening-result__hero">
        <span className="screening-result__hero-icon" aria-hidden="true">
          <HeroIcon />
        </span>
        <div className="screening-result__hero-text">
          <span className={`screening-result__decision screening-result__decision--${result.decision}`}>
            {bt(result.decision_label || String(result.decision).toUpperCase())}
          </span>
          <h3>{t(hero.title)}</h3>
          <p>{t(hero.text)}</p>
        </div>
        {hasClassification ? (
          <div
            className="screening-result__score"
            aria-label={t('Confidence {value}%', { value: confidencePercent })}
          >
            <strong>{confidencePercent}%</strong>
            <span>{t('confidence')}</span>
          </div>
        ) : null}
      </header>

      {file ? (
        <div className="screening-result__source">
          <ImagePreview file={file} previewUrl={previewUrl} source={source} />
        </div>
      ) : null}

      <div className="screening-result__grid">
        <div className="screening-result__col">
          {hasClassification ? (
            <article className="result-card">
              <div className="result-card__head">
                <h4>{t(classificationTitle)}</h4>
                {classifierChip ? (
                  <span className={`result-chip ${classifierChip.className}`}>
                    {t(classifierChip.label)}
                  </span>
                ) : null}
              </div>

              <div className="result-class">
                <span className="result-class__name">{predictedLabel}</span>
                <span className="result-class__confidence">
                  {t('{value}% confidence', { value: confidencePercent })}
                </span>
              </div>
              <p className="result-card__text">
                {t(
                  CLASS_DESCRIPTIONS[result.predicted_class] ||
                    'Classification produced by the AI model.',
                )}
              </p>

              <ul className="prob-bars" aria-label={t('Class probabilities')}>
                {probabilities.map((item) => (
                  <li
                    key={item.key}
                    className={`prob-bar${item.key === result.predicted_class ? ' is-top' : ''}`}
                  >
                    <span className="prob-bar__label">{item.label}</span>
                    <span className="prob-bar__track" aria-hidden="true">
                      <span
                        className="prob-bar__fill"
                        style={{ width: `${Math.max(2, Math.round(item.value * 100))}%` }}
                      />
                    </span>
                    <span className="prob-bar__value">{toPercent(item.value)}%</span>
                  </li>
                ))}
              </ul>

              <div className="confidence-meter">
                <div
                  className="confidence-meter__track"
                  role="img"
                  aria-label={t(
                    'Decision scale: reject below {reject}%, review {reject} to {accept}%, accept {accept}% and above. This result: {confidence}%.',
                    {
                      reject: rejectEdge,
                      accept: acceptEdge,
                      confidence: confidencePercent,
                    },
                  )}
                >
                  <span
                    className="confidence-meter__zone confidence-meter__zone--reject"
                    style={{ width: `${rejectEdge}%` }}
                  />
                  <span
                    className="confidence-meter__zone confidence-meter__zone--review"
                    style={{ width: `${Math.max(0, acceptEdge - rejectEdge)}%` }}
                  />
                  <span
                    className="confidence-meter__zone confidence-meter__zone--accept"
                    style={{ width: `${Math.max(0, 100 - acceptEdge)}%` }}
                  />
                  <span
                    className="confidence-meter__marker"
                    style={{ left: `${Math.min(97, Math.max(3, confidencePercent))}%` }}
                  />
                </div>
                <div className="confidence-meter__labels" aria-hidden="true">
                  <span>{t('REJECT < {reject}%', { reject: rejectEdge })}</span>
                  <span>{t('REVIEW {reject}–{accept}%', { reject: rejectEdge, accept: acceptEdge })}</span>
                  <span>{t('ACCEPT ≥ {accept}%', { accept: acceptEdge })}</span>
                </div>
                <p className="confidence-meter__caption">
                  {t('Initial thresholds from the project plan — not yet clinically validated.')}
                </p>
              </div>

              <p className="result-card__provenance">
                {t('Classifier: {name}', { name: bt(classifier.name || 'Unknown') })}
                {classifier.version && classifier.version !== '-' ? ` v${classifier.version}` : ''}
              </p>
            </article>
          ) : (
            <article className="result-card">
              <div className="result-card__head">
                <h4>{t('AI classification')}</h4>
                <span className="result-chip is-muted">{t('Not run')}</span>
              </div>
              <p className="result-card__text">
                {t(
                  'Classification only runs on images that pass every quality check, so no class or confidence score was produced for this photo.',
                )}
              </p>
            </article>
          )}

          <article className="result-card">
            <div className="result-card__head">
              <h4>{t('Why this result')}</h4>
            </div>
            {Array.isArray(result.reasons) && result.reasons.length > 0 ? (
              <ul className="reason-list">
                {result.reasons.map((reason, index) => (
                  <li key={index}>{bt(reason)}</li>
                ))}
              </ul>
            ) : null}
            {result.recommendation ? (
              <div className="result-recommendation">
                <strong>{t('What to do next')}</strong>
                <p>{bt(result.recommendation)}</p>
              </div>
            ) : null}
          </article>
        </div>

        <div className="screening-result__col">
          <article className="result-card">
            <div className="result-card__head">
              <h4>{t('Image quality checks')}</h4>
              <span className={`result-chip ${quality.passed ? 'is-pass' : 'is-fail'}`}>
                {t('{passed} / {total} passed', { passed: passedCount, total: orderedChecks.length })}
              </span>
            </div>
            <ul className="quality-list">
              {orderedChecks.map((check) => (
                <li
                  key={check.key}
                  className={`quality-item${check.passed ? ' is-pass' : ' is-fail'}`}
                >
                  <span className="quality-item__icon" aria-hidden="true">
                    {check.passed ? <CheckIcon /> : <CloseIcon />}
                  </span>
                  <div className="quality-item__body">
                    <div className="quality-item__top">
                      <strong>{bt(check.label)}</strong>
                      <span>{check.passed ? t('Passed') : t('Failed')}</span>
                    </div>
                    <p>{bt(check.message)}</p>
                    <small>{formatCheckValue(check, t)}</small>
                  </div>
                </li>
              ))}
            </ul>
          </article>

          <article className="result-card">
            <div className="result-card__head">
              <h4>{t('Report')}</h4>
            </div>
            {report ? (
              <div className="result-report">
                <span className="result-report__icon" aria-hidden="true">
                  <DocumentIcon />
                </span>
                <div>
                  <strong>{bt(report.title)}</strong>
                  <p>
                    {report.risk_level === 'review'
                      ? t(
                          'Saved to your reports as “In review”. It will be updated after a specialist checks the image.',
                        )
                      : t('Saved to your reports with the recommendation below.')}
                  </p>
                </div>
                {reportBadge ? (
                  <span className={`badge ${reportBadge.className}`}>{t(reportBadge.label)}</span>
                ) : null}
              </div>
            ) : (
              <div className="result-report result-report--none">
                <span className="result-report__icon" aria-hidden="true">
                  <DocumentIcon />
                </span>
                <div>
                  <strong>{t('No report was created')}</strong>
                  <p>
                    {t(
                      'Reports are only created for images that pass the quality checks and produce a usable result.',
                    )}
                  </p>
                </div>
              </div>
            )}
            <Link to="/patient/reports" className="result-link">
              {t('View my reports')}
            </Link>
          </article>
        </div>
      </div>

      {demoMode ? (
        <div className="screening-notice screening-notice--demo" role="note">
          <InfoIcon />
          <div>
            <strong>{t('Demo classifier — no trained AI model is installed yet')}</strong>
            <p>{bt(classifier.note)}</p>
          </div>
        </div>
      ) : null}

      <div className="screening-disclaimer" role="note">
        <ShieldIcon />
        <p>
          <strong>{t('SmartEye is a screening aid, not a medical diagnosis.')}</strong>{' '}
          {t(
            'A high or low confidence score does not prove that an eye is healthy or diseased. If you have eye pain, sudden vision changes, flashes of light or severe redness, seek medical care promptly.',
          )}
        </p>
      </div>

      <footer className="screening-result__actions">
        {onDownloadReport ? (
          <button
            type="button"
            className="btn btn--soft"
            onClick={onDownloadReport}
            disabled={downloadingReport}
            aria-busy={downloadingReport}
          >
            {downloadingReport ? (
              <span className="spinner" aria-hidden="true" />
            ) : (
              <DocumentIcon />
            )}
            {downloadingReport ? t('Preparing PDF...') : t('Download Report (PDF)')}
          </button>
        ) : null}
        {source === 'camera' ? (
          <>
            <button type="button" className="btn btn--primary" onClick={onRetake}>
              <CameraIcon />
              {t('Retake Photo')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={onUploadAnother}>
              <UploadIcon />
              {t('Upload Another')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn--primary" onClick={onUploadAnother}>
              <UploadIcon />
              {t('Upload Another')}
            </button>
            {onRetake ? (
              <button type="button" className="btn btn--ghost" onClick={onRetake}>
                <CameraIcon />
                {t('Take a Photo')}
              </button>
            ) : null}
          </>
        )}
        <Link to="/patient" className="btn btn--ghost">
          {t('Back to Dashboard')}
        </Link>
      </footer>
    </section>
  )
}
