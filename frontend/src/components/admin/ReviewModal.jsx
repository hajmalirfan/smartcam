import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertIcon, CloseIcon, DocumentIcon } from '../common/icons'
import { useI18n } from '../../i18n/LanguageContext'
import { adminService } from '../../services/adminService'
import { formatDateTime, formatPercent } from '../../utils/format'

export default function ReviewModal({ item, onClose, onReviewed }) {
  const { t, bt } = useI18n()
  const [note, setNote] = useState('')
  const [action, setAction] = useState(null) // null | 'accept' | 'reject'
  const [error, setError] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [imageType, setImageType] = useState('')
  const [imageLoading, setImageLoading] = useState(true)
  const [imageError, setImageError] = useState('')

  const busy = action !== null

  // Close on Escape unless a decision is being submitted.
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [busy, onClose])

  // Lock page scroll behind the dialog.
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  // Load the private eye image with the admin token and keep an object URL.
  useEffect(() => {
    const controller = new AbortController()
    let objectUrl = ''

    setImageLoading(true)
    setImageError('')
    setImageUrl('')
    setImageType('')

    adminService
      .getScreeningImage(item.id, { signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setImageUrl(objectUrl)
        setImageType(blob.type || '')
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setImageError(err?.message || 'The eye image could not be loaded.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setImageLoading(false)
      })

    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [item.id])

  async function submitReview(decision) {
    if (busy) return
    setAction(decision)
    setError('')
    try {
      await adminService.reviewScreening(item.id, decision, note.trim())
      onReviewed()
    } catch (err) {
      setError(err?.message || 'The review could not be saved. Please try again.')
      setAction(null)
    }
  }

  const isPdf = imageType.includes('pdf')
  const reasons = Array.isArray(item.reasons) ? item.reasons : []

  // Portal to <body> so the fixed overlay is positioned against the viewport,
  // not the animated page wrapper.
  return createPortal(
    <div
      className="admin-modal"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        className="admin-modal__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-modal-title"
      >
        <div className="admin-modal__header">
          <div>
            <h3 id="review-modal-title">{t('Review screening #{id}', { id: item.id })}</h3>
            <p>
              {item.patient_name || t('Unnamed patient')} · {item.patient_email}
            </p>
          </div>
          <button
            type="button"
            className="admin-modal__close"
            onClick={onClose}
            disabled={busy}
            aria-label={t('Close review dialog')}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="admin-modal__body">
          <div className="admin-review__image">
            {imageLoading ? (
              <span className="admin-review__loading">
                <span className="spinner" aria-hidden="true" />
                {t('Loading eye image...')}
              </span>
            ) : null}
            {!imageLoading && imageError ? (
              <span className="admin-review__loading">{t(imageError)}</span>
            ) : null}
            {!imageLoading && imageUrl && !isPdf ? (
              <img
                src={imageUrl}
                alt={t('Eye image submitted for screening {id}', { id: item.id })}
              />
            ) : null}
            {!imageLoading && imageUrl && isPdf ? (
              <div className="admin-review__file">
                <DocumentIcon />
                <span>{t('This patient uploaded a PDF document.')}</span>
                <a
                  href={imageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn--ghost"
                >
                  {t('Open PDF')}
                </a>
              </div>
            ) : null}
          </div>

          <div className="admin-review__details">
            <div className="admin-review__summary">
              <span className="badge badge--amber">
                {t('AI suggestion: {label}', {
                  label: bt(item.predicted_class_label || 'Unclassified'),
                })}
              </span>
              <span className="badge badge--blue">
                {t('Confidence {value}', { value: formatPercent(item.confidence) })}
              </span>
            </div>
            <p className="admin-review__date">
              {t('Submitted {date}', { date: formatDateTime(item.created_at) })}
            </p>

            {reasons.length > 0 ? (
              <div>
                <p className="admin-review__label">{t('Why a human is reviewing')}</p>
                <ul className="admin-review__reasons">
                  {reasons.map((reason) => (
                    <li key={reason}>{bt(reason)}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div>
              <label htmlFor="review-note" className="admin-review__label">
                {t('Reviewer note (optional)')}
              </label>
              <textarea
                id="review-note"
                className="admin-review__textarea"
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t('Add a short note for the patient record...')}
                disabled={busy}
              />
            </div>

            <p className="admin-review__hint">
              {t(
                "Accepting confirms the AI result and updates the patient's report. Rejecting removes the pending report and asks the patient to retake the photo.",
              )}
            </p>

            {error ? (
              <div className="form-alert form-alert--error" role="alert">
                <AlertIcon />
                <span>{t(error)}</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="admin-modal__footer">
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--danger-outline"
            onClick={() => submitReview('reject')}
            disabled={busy}
            aria-busy={action === 'reject'}
          >
            {action === 'reject' ? <span className="spinner" aria-hidden="true" /> : null}
            {action === 'reject' ? t('Rejecting...') : t('Reject result')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => submitReview('accept')}
            disabled={busy}
            aria-busy={action === 'accept'}
          >
            {action === 'accept' ? <span className="spinner" aria-hidden="true" /> : null}
            {action === 'accept' ? t('Accepting...') : t('Accept result')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
