import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Loader from '../../components/common/Loader'
import ScreeningResultPanel from '../../components/patient/ScreeningResult'
import { AlertIcon } from '../../components/common/icons'
import { useI18n } from '../../i18n/LanguageContext'
import { screeningService } from '../../services/screeningService'
import { asPdfBlob, saveBlob } from '../../utils/download'

function formatDateTime(value, locale) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/**
 * Saved screening result page (/patient/screening/:screeningId).
 * Opened right after POST /screenings completes (result handed over through
 * router state) or reloaded later by fetching the screening and its photo.
 */
export default function ScreeningResultPage() {
  const { screeningId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { t, locale } = useI18n()

  const preloaded = location.state?.screening
  const initial = preloaded && String(preloaded.id) === String(screeningId) ? preloaded : null

  const [screening, setScreening] = useState(initial)
  const [status, setStatus] = useState(initial ? 'ready' : 'loading')
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [photo, setPhoto] = useState(null) // { file, previewUrl }
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')

  // Load the saved screening when the page is opened directly or refreshed.
  useEffect(() => {
    if (initial) {
      setScreening(initial)
      setStatus('ready')
      setError('')
      return undefined
    }

    const controller = new AbortController()
    setStatus('loading')
    setError('')

    screeningService
      .getScreening(screeningId, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        setScreening(data)
        setStatus('ready')
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return
        setError(err?.message || 'Unable to load this screening result.')
        setStatus('error')
      })

    return () => controller.abort()
  }, [screeningId, initial, reloadKey])

  // The stored eye photo is private: fetch it with the auth token, then show
  // it through a short-lived object URL / File for the result panel preview.
  useEffect(() => {
    setPhoto(null)
    if (!screening) return undefined

    let cancelled = false
    let objectUrl = null
    const controller = new AbortController()
    const name = screening.image?.original_filename || `screening-${screening.id}.jpg`
    const type = screening.image?.content_type || 'image/jpeg'

    screeningService
      .getScreeningImage(screening.id, { signal: controller.signal })
      .then((blob) => {
        if (cancelled) return
        const file = new File([blob], name, { type })
        if (type.startsWith('image/')) {
          objectUrl = URL.createObjectURL(blob)
        }
        setPhoto({ file, previewUrl: objectUrl })
      })
      .catch(() => {
        // The result itself is still shown if the photo cannot be loaded.
      })

    return () => {
      cancelled = true
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [screening])

  if (status === 'loading') {
    return (
      <div className="patient-page">
        <section className="panel-card" aria-busy="true">
          <Loader label={t('Loading screening result...')} />
        </section>
      </div>
    )
  }

  if (status === 'error' || !screening) {
    return (
      <div className="patient-page">
        <section className="panel-card" role="alert">
          <div className="empty-state">
            <span className="empty-state__icon empty-state__icon--lg empty-state__icon--danger">
              <AlertIcon />
            </span>
            <h3>{t('Could not load this screening result')}</h3>
            <p>{t(error || 'The screening result could not be found.')}</p>
            <div className="empty-state__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setReloadKey((value) => value + 1)}
              >
                {t('Try Again')}
              </button>
              <Link to="/patient/screening" className="btn btn--ghost">
                {t('New Screening')}
              </Link>
              <Link to="/patient" className="btn btn--ghost">
                {t('Back to Dashboard')}
              </Link>
            </div>
          </div>
        </section>
      </div>
    )
  }

  // Download the PDF report built from this screening's stored analysis.
  async function handleDownloadReport() {
    if (downloading || !screening) return
    setDownloading(true)
    setDownloadError('')
    try {
      const pdf = await screeningService.getReportPdf(screening.id)
      saveBlob(asPdfBlob(pdf), `SmartEye-Screening-Report-${screening.id}.pdf`)
    } catch (err) {
      setDownloadError(err?.message || 'The PDF report could not be downloaded. Please try again.')
    } finally {
      setDownloading(false)
    }
  }

  const dateText = formatDateTime(screening.created_at, locale)

  return (
    <div className="patient-page">
      <div className="page-heading">
        <div>
          <h2>{t('Screening Result')}</h2>
          <p>
            {t('Screening #{id}', { id: screening.id })}
            {dateText ? ` - ${dateText}` : ''}
          </p>
        </div>
        <Link to="/patient/screening" className="btn btn--ghost">
          {t('New Screening')}
        </Link>
      </div>

      {downloadError ? (
        <div className="form-alert form-alert--error result-download-alert" role="alert">
          <AlertIcon />
          <span>{t(downloadError)}</span>
        </div>
      ) : null}

      <div className="result-panel">
        <ScreeningResultPanel
          result={screening}
          file={photo?.file || null}
          previewUrl={photo?.previewUrl || null}
          source={screening.image?.source || 'upload'}
          onUploadAnother={() => navigate('/patient/screening?action=upload')}
          onRetake={() => navigate('/patient/screening?action=camera')}
          onDownloadReport={handleDownloadReport}
          downloadingReport={downloading}
        />
      </div>
    </div>
  )
}
