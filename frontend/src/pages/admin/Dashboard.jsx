import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Loader from '../../components/common/Loader'
import ScreeningTable from '../../components/admin/ScreeningTable'
import StatisticsCard from '../../components/admin/StatisticsCard'
import ReviewModal from '../../components/admin/ReviewModal'
import {
  AlertIcon,
  CameraIcon,
  CheckCircleIcon,
  ClockIcon,
  DocumentIcon,
  ShieldIcon,
  UserIcon,
} from '../../components/common/icons'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
import { adminService } from '../../services/adminService'
import { formatDateTime, formatPercent, initialsFor } from '../../utils/format'

const ACTIVITY_DAYS = 7
const DECISION_SERIES = [
  { key: 'accept', label: 'Accepted', tone: 'green' },
  { key: 'review', label: 'Human review', tone: 'amber' },
  { key: 'reject', label: 'Rejected', tone: 'red' },
]
const CLASS_META = {
  normal: { label: 'Normal', tone: 'blue' },
  cataract: { label: 'Cataract', tone: 'amber' },
  pterygium: { label: 'Pterygium', tone: 'violet' },
}

function labelForClass(key) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase())
}

function ModelUsageChart({ activity }) {
  const { t } = useI18n()
  const days = Array.isArray(activity) ? activity : []
  const totals = DECISION_SERIES.map((series) => ({
    ...series,
    count: days.reduce((sum, day) => sum + (day[series.key] || 0), 0),
  }))
  const maxTotal = days.reduce((max, day) => Math.max(max, day.total || 0), 0)
  const hasActivity = maxTotal > 0
  // Round the axis up to a multiple of 4 so the quarter gridlines stay whole numbers.
  const axisMax = Math.max(4, Math.ceil(maxTotal / 4) * 4)
  const ticks = [axisMax, (axisMax * 3) / 4, axisMax / 2, axisMax / 4, 0]

  const daySummary = days
    .map(
      (day) =>
        `${day.label}, ${day.total} ${t(day.total === 1 ? 'screening' : 'screenings')}`,
    )
    .join('; ')
  const chartLabel = t('Screening activity over the last {days} days: {summary}.', {
    days: ACTIVITY_DAYS,
    summary: daySummary,
  })

  return (
    <>
      <div className="usage-chart" role="img" aria-label={chartLabel}>
        <div className="usage-chart__scale" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>

        <div className="usage-chart__plot">
          <div className="usage-chart__gridlines" aria-hidden="true">
            {ticks.map((tick) => (
              <span key={tick} />
            ))}
          </div>

          <div className="usage-chart__bars" aria-hidden="true">
            {days.map((day) => (
              <div key={day.date} className="usage-bar">
                {day.total > 0 ? (
                  <div
                    className="usage-bar__col"
                    style={{ height: `${((day.total || 0) / axisMax) * 100}%` }}
                    title={t(
                      'Total {total} · {accepted} accepted · {review} in review · {rejected} rejected',
                      {
                        total: day.total,
                        accepted: day.accept || 0,
                        review: day.review || 0,
                        rejected: day.reject || 0,
                      },
                    )}
                  >
                    <span className="usage-bar__value">{day.total}</span>
                    <div className="usage-bar__stack">
                      {DECISION_SERIES.filter(({ key }) => (day[key] || 0) > 0).map(
                        ({ key, tone }) => (
                          <span
                            key={key}
                            className={`usage-bar__seg usage-bar__seg--${tone}`}
                            style={{ height: `${((day[key] || 0) / day.total) * 100}%` }}
                          />
                        ),
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          {!hasActivity ? (
            <div className="usage-chart__empty" aria-hidden="true">
              <span>{t('No screening activity in the last {days} days', { days: ACTIVITY_DAYS })}</span>
            </div>
          ) : null}
        </div>

        <span aria-hidden="true" />

        <div className="usage-chart__labels" aria-hidden="true">
          {days.map((day) => (
            <span key={day.date} title={day.date}>
              {day.label}
            </span>
          ))}
        </div>
      </div>

      <div className="model-usage__footer">
        <ul className="usage-legend" aria-label={t('Screening decisions in this period')}>
          {totals.map((item) => (
            <li key={item.key}>
              <span
                className={`usage-legend__dot usage-legend__dot--${item.tone}`}
                aria-hidden="true"
              />
              <span>{t(item.label)}</span>
              <strong>{item.count}</strong>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

function ModelOutcomes({ overview }) {
  const { t, bt } = useI18n()
  const distribution = Object.entries(overview.class_distribution || {}).map(([key, count]) => {
    const meta = CLASS_META[key] || { label: labelForClass(key), tone: 'slate' }
    return { key, count, ...meta }
  })
  const analysed = overview.analysed || 0
  const model = overview.model || { mode: 'not_run', name: 'Not run', version: '-' }

  const modelBadge =
    model.mode === 'trained'
      ? 'Trained classifier'
      : model.mode === 'heuristic_demo'
        ? 'Demo heuristic'
        : 'Not run yet'

  return (
    <section className="panel-card admin-outcomes" aria-labelledby="admin-outcomes-heading">
      <div className="panel-card__header">
        <div>
          <h3 id="admin-outcomes-heading">{t('Model & outcomes')}</h3>
          <p>{t('Classification results and decision split')}</p>
        </div>
        <span className="panel-card__badge">{t(modelBadge)}</span>
      </div>

      <p className="admin-outcomes__subhead">{t('Predicted classes')}</p>
      <div className="admin-class-list">
        {distribution.map((item) => {
          const percent = analysed > 0 ? Math.round((item.count / analysed) * 100) : 0
          return (
            <div className="admin-class-row" key={item.key}>
              <span className="admin-class-row__label">{t(item.label)}</span>
              <span className="admin-class-row__bar" aria-hidden="true">
                <span
                  className={`admin-class-row__fill admin-class-row__fill--${item.tone}`}
                  style={{ width: `${percent}%` }}
                />
              </span>
              <span className="admin-class-row__count">
                {item.count}
                <em>{percent}%</em>
              </span>
            </div>
          )
        })}
      </div>

      <div className="admin-decision-split">
        <div className="admin-decision-chip">
          <strong>{overview.accepted}</strong>
          <span>{t('Accepted')}</span>
        </div>
        <div className="admin-decision-chip">
          <strong>{overview.in_review}</strong>
          <span>{t('In review')}</span>
        </div>
        <div className="admin-decision-chip">
          <strong>{overview.rejected}</strong>
          <span>{t('Rejected')}</span>
        </div>
      </div>

      <p className="admin-outcomes__model">
        <ShieldIcon />
        <span>
          {bt(model.name)}
          {model.version && model.version !== '-' ? ` · v${model.version}` : ''}
        </span>
      </p>
    </section>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { t, bt } = useI18n()
  const [overview, setOverview] = useState(null)
  const [queue, setQueue] = useState([])
  const [recent, setRecent] = useState([])
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [error, setError] = useState('')
  const [refreshError, setRefreshError] = useState('')
  const [selected, setSelected] = useState(null)

  const firstName = (user?.fullName || user?.full_name || '').trim().split(/\s+/)[0] || ''

  const loadDashboard = useCallback(async (signal, { silent = false } = {}) => {
    if (!silent) setStatus('loading')
    setError('')
    if (!silent) setRefreshError('')
    try {
      const [overviewData, queueData, recentData] = await Promise.all([
        adminService.getOverview({ signal }),
        adminService.listReviewQueue({ signal }),
        adminService.listScreenings({ limit: 6, signal }),
      ])
      if (signal?.aborted) return
      setOverview(overviewData)
      setQueue(queueData)
      setRecent(recentData)
      setRefreshError('')
      setStatus('ready')
    } catch (err) {
      if (signal?.aborted) return
      const message = err?.message || 'Unable to load the admin dashboard. Please try again.'
      if (silent) setRefreshError(message)
      else {
        setError(message)
        setStatus('error')
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadDashboard(controller.signal)
    return () => controller.abort()
  }, [loadDashboard])

  const stats = useMemo(() => {
    if (!overview) return []
    return [
      {
        label: 'Total users',
        value: overview.total_users,
        hint: `${t(overview.total_patients === 1 ? '{count} patient' : '{count} patients', {
          count: overview.total_patients,
        })} · ${t(overview.total_admins === 1 ? '{count} admin' : '{count} admins', {
          count: overview.total_admins,
        })} · ${t('{count} active', { count: overview.active_users })}`,
        icon: UserIcon,
        tone: 'blue',
      },
      {
        label: 'Total screenings',
        value: overview.total_screenings,
        hint: t('{count} in the last {days} days', {
          count: overview.screenings_last_7_days,
          days: ACTIVITY_DAYS,
        }),
        icon: CameraIcon,
        tone: 'violet',
      },
      {
        label: 'Pending reviews',
        value: overview.pending_reviews,
        hint:
          overview.pending_reviews > 0
            ? t('Awaiting a specialist decision')
            : t('No cases waiting for review'),
        icon: ClockIcon,
        tone: 'amber',
      },
      {
        label: 'Avg. confidence',
        value: formatPercent(overview.avg_confidence),
        hint: overview.analysed
          ? t(
              overview.analysed === 1
                ? 'Across {count} analysed image'
                : 'Across {count} analysed images',
              { count: overview.analysed },
            )
          : t('No analysed images yet'),
        icon: ShieldIcon,
        tone: 'green',
      },
    ]
  }, [overview, t])

  function handleReviewed() {
    setSelected(null)
    loadDashboard(undefined, { silent: true })
  }

  return (
    <div className="patient-page admin-page">
      <div className="page-heading">
        <div>
          <h2>{t('Welcome back, {name}', { name: firstName || t('Admin') })}</h2>
          <p>{t('Monitor patients, screening activity and the human-review queue.')}</p>
        </div>
        <span className="panel-card__badge">
          <ShieldIcon />
          {t('Administrator')}
        </span>
      </div>

      {status === 'loading' ? (
        <section className="panel-card" aria-busy="true">
          <Loader label={t('Loading admin dashboard...')} />
        </section>
      ) : null}

      {status === 'error' ? (
        <section className="panel-card" role="alert">
          <div className="empty-state">
            <span className="empty-state__icon empty-state__icon--lg empty-state__icon--danger">
              <AlertIcon />
            </span>
            <h3>{t('Could not load the dashboard')}</h3>
            <p>{t(error)}</p>
            <div className="empty-state__actions">
              <button type="button" className="btn btn--primary" onClick={() => loadDashboard()}>
                {t('Try Again')}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {status === 'ready' && overview ? (
        <>
          {refreshError ? (
            <div className="form-alert form-alert--error" role="alert">
              <AlertIcon />
              <span>{t(refreshError)}</span>
            </div>
          ) : null}

          <div className="admin-stat-grid">
            {stats.map((stat) => (
              <StatisticsCard key={stat.label} {...stat} label={t(stat.label)} />
            ))}
          </div>

          <div className="admin-overview-grid">
            <section className="panel-card admin-activity" aria-labelledby="admin-activity-heading">
              <div className="panel-card__header">
                <div>
                  <h3 id="admin-activity-heading">{t('Model usage')}</h3>
                  <p>{t('AI screening runs over the last {days} days', { days: ACTIVITY_DAYS })}</p>
                </div>
                <span className="panel-card__badge">
                  <ClockIcon />
                  {t('Last {days} days', { days: ACTIVITY_DAYS })}
                </span>
              </div>
              <ModelUsageChart activity={overview.activity} />
            </section>

            <ModelOutcomes overview={overview} />
          </div>

          <section className="panel-card admin-queue" aria-labelledby="admin-queue-heading">
            <div className="panel-card__header">
              <div>
                <h3 id="admin-queue-heading">{t('Human review queue')}</h3>
                <p>{t('HUMAN REVIEW cases waiting for a specialist decision')}</p>
              </div>
              <span className={`badge ${queue.length > 0 ? 'badge--amber' : 'badge--green'}`}>
                {t('{count} pending', { count: queue.length })}
              </span>
            </div>

            {queue.length === 0 ? (
              <div className="empty-state empty-state--compact">
                <span className="empty-state__icon">
                  <CheckCircleIcon />
                </span>
                <h4>{t('All caught up')}</h4>
                <p>{t('No screenings are waiting for human review right now.')}</p>
              </div>
            ) : (
              <div className="admin-queue__list">
                {queue.map((item) => (
                  <article className="admin-queue__item" key={item.id}>
                    <div className="admin-queue__main">
                      <div className="admin-queue__top">
                        <div className="admin-queue__patient">
                          <span className="admin-avatar" aria-hidden="true">
                            {initialsFor(item.patient_name, item.patient_email)}
                          </span>
                          <div>
                            <strong>{item.patient_name || t('Unnamed patient')}</strong>
                            <span>{item.patient_email}</span>
                          </div>
                        </div>
                        <span className="badge badge--amber">
                          {bt(item.predicted_class_label || 'Unclassified')} ·{' '}
                          {formatPercent(item.confidence)}
                        </span>
                      </div>
                      <p className="admin-queue__meta">
                        {t('Screening #{id} · {date}', {
                          id: item.id,
                          date: formatDateTime(item.created_at),
                        })}
                      </p>
                      {Array.isArray(item.reasons) && item.reasons.length > 0 ? (
                        <ul className="admin-queue__reasons">
                          {item.reasons.slice(0, 2).map((reason) => (
                            <li key={reason}>{bt(reason)}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                    <div className="admin-queue__actions">
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => setSelected(item)}
                      >
                        {t('Review case')}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel-card" aria-labelledby="admin-recent-heading">
            <div className="panel-card__header">
              <div>
                <h3 id="admin-recent-heading">{t('Recent screenings')}</h3>
                <p>{t('Latest AI screening runs across all patients')}</p>
              </div>
              <Link to="/admin/screenings" className="text-link">
                {t('View all')}
              </Link>
            </div>

            {recent.length === 0 ? (
              <div className="empty-state empty-state--compact">
                <span className="empty-state__icon">
                  <DocumentIcon />
                </span>
                <h4>{t('No screenings yet')}</h4>
                <p>{t('Patient screening runs will appear here as soon as they are submitted.')}</p>
              </div>
            ) : (
              <ScreeningTable items={recent} />
            )}
          </section>
        </>
      ) : null}

      {selected ? (
        <ReviewModal
          item={selected}
          onClose={() => setSelected(null)}
          onReviewed={handleReviewed}
        />
      ) : null}
    </div>
  )
}
