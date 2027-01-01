import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Loader from '../../components/common/Loader'
import { AlertIcon, DocumentIcon } from '../../components/common/icons'
import { useI18n } from '../../i18n/LanguageContext'
import { reportService } from '../../services/reportService'
import { screeningService } from '../../services/screeningService'
import { asPdfBlob, saveBlob } from '../../utils/download'

function formatDate(value, locale) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
}

function riskBadge(riskLevel) {
  const level = String(riskLevel || '').toLowerCase()
  if (level === 'low') return { label: 'Low risk', className: 'badge--green' }
  if (level === 'moderate' || level === 'medium') return { label: 'Moderate risk', className: 'badge--blue' }
  if (level === 'high' || level === 'severe') return { label: 'High risk', className: 'badge--red' }
  if (level === 'review') return { label: 'In review', className: 'badge--amber' }
  return { label: riskLevel, className: 'badge--blue' }
}

export default function Reports() {
  const { t, locale } = useI18n()
  const [reports, setReports] = useState([])
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'error'
  const [error, setError] = useState('')
  const [downloadingId, setDownloadingId] = useState(null)
  const [downloadError, setDownloadError] = useState('')

  const loadReports = useCallback(async (signal) => {
    setStatus('loading')
    setError('')
    try {
      const items = await reportService.list({ signal })
      if (signal?.aborted) return
      setReports(items)
      setStatus('ready')
    } catch (err) {
      if (signal?.aborted) return
      setError(err?.message || 'Unable to load your reports. Please try again.')
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadReports(controller.signal)
    return () => controller.abort()
  }, [loadReports])

  // Download the PDF report generated from the screening that produced it.
  async function handleDownloadPdf(report) {
    if (!report.screeningId || downloadingId !== null) return
    setDownloadingId(report.id)
    setDownloadError('')
    try {
      const pdf = await screeningService.getReportPdf(report.screeningId)
      saveBlob(asPdfBlob(pdf), `SmartEye-Screening-Report-${report.screeningId}.pdf`)
    } catch (err) {
      setDownloadError(err?.message || 'The PDF report could not be downloaded. Please try again.')
    } finally {
      setDownloadingId(null)
    }
  }

  const countLabel =
    reports.length === 1
      ? t('{count} report', { count: reports.length })
      : t('{count} reports', { count: reports.length })

  return (
    <div className="patient-page">
      <div className="page-heading">
        <div>
          <h2>{t('Screening Reports')}</h2>
          <p>{t('Review your AI eye screening results, history and recommendations.')}</p>
        </div>
        {status === 'ready' ? <span className="count-pill">{countLabel}</span> : null}
      </div>

      {downloadError ? (
        <div className="form-alert form-alert--error report-download-alert" role="alert">
          <AlertIcon />
          <span>{t(downloadError)}</span>
        </div>
      ) : null}

      {status === 'loading' ? (
        <section className="panel-card" aria-busy="true">
          <Loader label={t('Loading your reports...')} />
        </section>
      ) : null}

      {status === 'error' ? (
        <section className="panel-card" role="alert">
          <div className="empty-state">
            <span className="empty-state__icon empty-state__icon--lg empty-state__icon--danger">
              <AlertIcon />
            </span>
            <h3>{t('Could not load reports')}</h3>
            <p>{t(error)}</p>
            <div className="empty-state__actions">
              <button type="button" className="btn btn--primary" onClick={() => loadReports()}>
                {t('Try Again')}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {status === 'ready' && reports.length === 0 ? (
        <section className="panel-card" aria-labelledby="reports-empty-heading">
          <div className="empty-state">
            <span className="empty-state__icon empty-state__icon--lg">
              <DocumentIcon />
            </span>
            <h3 id="reports-empty-heading">{t('No reports yet')}</h3>
            <p>
              {t(
                "You haven't completed any eye screenings yet. When you do, your reports will be saved here.",
              )}
            </p>
            <div className="empty-state__actions">
              <Link to="/patient" className="btn btn--ghost">
                {t('Back to Dashboard')}
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {status === 'ready' && reports.length > 0 ? (
        <section className="report-list" aria-label={t('Your reports')}>
          {reports.map((report) => {
            const badge = report.riskLevel ? riskBadge(report.riskLevel) : null
            const date = formatDate(report.createdAt, locale)
            return (
              <article key={report.id} className="panel-card report-item">
                <div className="report-item__head">
                  <div>
                    <h3>{t(report.title)}</h3>
                    {date ? <p className="report-item__date">{date}</p> : null}
                  </div>
                  {badge ? (
                    <span className={`badge ${badge.className}`}>{t(badge.label)}</span>
                  ) : null}
                </div>
                {report.summary ? <p className="report-item__text">{t(report.summary)}</p> : null}
                {report.recommendation ? (
                  <div className="report-item__rec">
                    <strong>{t('Recommendation')}</strong>
                    <p>{t(report.recommendation)}</p>
                  </div>
                ) : null}
                {report.screeningId ? (
                  <div className="report-item__actions">
                    <Link to={`/patient/screening/${report.screeningId}`} className="btn btn--ghost">
                      {t('View Result')}
                    </Link>
                    <button
                      type="button"
                      className="btn btn--soft"
                      onClick={() => handleDownloadPdf(report)}
                      disabled={downloadingId === report.id}
                      aria-busy={downloadingId === report.id}
                    >
                      {downloadingId === report.id ? (
                        <span className="spinner" aria-hidden="true" />
                      ) : (
                        <DocumentIcon />
                      )}
                      {downloadingId === report.id ? t('Preparing PDF...') : t('Download PDF')}
                    </button>
                  </div>
                ) : null}
              </article>
            )
          })}
        </section>
      ) : null}
    </div>
  )
}
