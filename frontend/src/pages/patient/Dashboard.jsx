import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Loader from '../../components/common/Loader'
import {
  AlertIcon,
  ChevronRightIcon,
  ClockIcon,
  DocumentIcon,
  EyeIcon,
  SparklesIcon,
  UserIcon,
} from '../../components/common/icons'
import { useAuth } from '../../context/AuthContext'
import { screeningService } from '../../services/screeningService'

const QUICK_ACTIONS = [
  {
    to: '/patient/reports',
    icon: DocumentIcon,
    title: 'View Reports',
    text: 'See your screening history, AI results and recommendations.',
  },
  {
    to: '/patient/assistant',
    icon: SparklesIcon,
    title: 'Ask SmartEye AI',
    text: 'Chat about eye screening, results or general eye care.',
  },
  {
    to: '/patient/profile',
    icon: UserIcon,
    title: 'Your Profile',
    text: 'Review the account details linked to your screenings.',
  },
]

const USAGE_DAYS = 7

// One series per possible model outcome, in bottom-to-top stacking order.
const USAGE_CATEGORIES = [
  { key: 'normal', label: 'Normal', tone: 'blue' },
  { key: 'cataract', label: 'Cataract', tone: 'amber' },
  { key: 'pterygium', label: 'Pterygium', tone: 'violet' },
  { key: 'other', label: 'Other', tone: 'teal' },
  { key: 'unclassified', label: 'Not analyzed', tone: 'slate' },
]
const KNOWN_CLASSES = new Set(['normal', 'cataract', 'pterygium'])

function localDateKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function categoryFor(screening) {
  if (!screening?.predicted_class) return 'unclassified'
  return KNOWN_CLASSES.has(screening.predicted_class) ? screening.predicted_class : 'other'
}

function buildUsage(screenings) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const days = []
  for (let offset = USAGE_DAYS - 1; offset >= 0; offset -= 1) {
    const date = new Date(today)
    date.setDate(today.getDate() - offset)
    const counts = {}
    USAGE_CATEGORIES.forEach(({ key }) => {
      counts[key] = 0
    })
    days.push({
      key: localDateKey(date),
      label: date.toLocaleDateString('en-US', { weekday: 'short' }),
      fullLabel: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      counts,
      total: 0,
    })
  }
  const byKey = new Map(days.map((day) => [day.key, day]))
  const categoryCounts = {}
  USAGE_CATEGORIES.forEach(({ key }) => {
    categoryCounts[key] = 0
  })
  const classCounts = new Map()
  let screeningCount = 0
  let analysedCount = 0
  let confidenceSum = 0
  let confidenceCount = 0

  screenings.forEach((screening) => {
    const created = new Date(screening?.created_at)
    if (Number.isNaN(created.getTime())) return
    const bucket = byKey.get(localDateKey(created))
    if (!bucket) return

    screeningCount += 1
    const category = categoryFor(screening)
    bucket.counts[category] += 1
    bucket.total += 1
    categoryCounts[category] += 1

    if (screening.predicted_class) {
      analysedCount += 1
      classCounts.set(
        screening.predicted_class,
        (classCounts.get(screening.predicted_class) || 0) + 1,
      )
      if (typeof screening.confidence === 'number' && Number.isFinite(screening.confidence)) {
        confidenceSum += screening.confidence
        confidenceCount += 1
      }
    }
  })

  let topResult = null
  let topCount = 0
  classCounts.forEach((count, classKey) => {
    if (count > topCount) {
      topCount = count
      const known = USAGE_CATEGORIES.find((item) => item.key === classKey)
      topResult = known
        ? known.label
        : classKey.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase())
    }
  })

  const maxTotal = days.reduce((max, day) => Math.max(max, day.total), 0)
  // Round the axis up to a multiple of 4 so the quarter gridlines stay whole numbers.
  const axisMax = Math.max(4, Math.ceil(maxTotal / 4) * 4)
  const ticks = [axisMax, (axisMax * 3) / 4, axisMax / 2, axisMax / 4, 0]

  const legend = USAGE_CATEGORIES.filter(
    ({ key }) => key !== 'other' || categoryCounts.other > 0,
  ).map((category) => ({ ...category, count: categoryCounts[category.key] }))

  return {
    days,
    axisMax,
    ticks,
    legend,
    screeningCount,
    analysedCount,
    averageConfidence:
      confidenceCount > 0 ? Math.round((confidenceSum / confidenceCount) * 100) : null,
    topResult,
    topCount,
  }
}

function UsageChart({ usage }) {
  const { days, axisMax, ticks, legend, screeningCount, analysedCount, averageConfidence, topResult, topCount } = usage
  const hasActivity = days.some((day) => day.total > 0)

  const chartLabel = `AI model usage over the last ${USAGE_DAYS} days: ${days
    .map((day) => `${day.fullLabel}, ${day.total} ${day.total === 1 ? 'screening' : 'screenings'}`)
    .join('; ')}.`

  const stats = [
    {
      label: 'AI analyses',
      value: String(analysedCount),
      hint: `${screeningCount} ${screeningCount === 1 ? 'screening' : 'screenings'} in ${USAGE_DAYS} days`,
    },
    {
      label: 'Avg. confidence',
      value: averageConfidence === null ? '—' : `${averageConfidence}%`,
      hint: averageConfidence === null ? 'No analysed images yet' : 'Across analysed images',
    },
    {
      label: 'Top result',
      value: topResult || '—',
      hint: topResult
        ? `${topCount} of ${analysedCount} ${analysedCount === 1 ? 'analysis' : 'analyses'}`
        : 'No model results yet',
    },
  ]

  return (
    <>
      <div className="model-usage__stats">
        {stats.map((stat) => (
          <div key={stat.label} className="model-usage__stat">
            <span className="model-usage__stat-label">{stat.label}</span>
            <strong className="model-usage__stat-value">{stat.value}</strong>
            <span className="model-usage__stat-hint">{stat.hint}</span>
          </div>
        ))}
      </div>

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
              <div key={day.key} className="usage-bar">
                {day.total > 0 ? (
                  <div
                    className="usage-bar__col"
                    style={{ height: `${(day.total / axisMax) * 100}%` }}
                    title={`${day.fullLabel}: ${day.total} ${
                      day.total === 1 ? 'screening' : 'screenings'
                    }`}
                  >
                    <span className="usage-bar__value">{day.total}</span>
                    <div className="usage-bar__stack">
                      {USAGE_CATEGORIES.filter(({ key }) => day.counts[key] > 0).map(
                        ({ key, tone }) => (
                          <span
                            key={key}
                            className={`usage-bar__seg usage-bar__seg--${tone}`}
                            style={{ height: `${(day.counts[key] / day.total) * 100}%` }}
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
              <span>No screening activity in the last {USAGE_DAYS} days</span>
            </div>
          ) : null}
        </div>

        <span aria-hidden="true" />

        <div className="usage-chart__labels" aria-hidden="true">
          {days.map((day) => (
            <span key={day.key} title={day.fullLabel}>
              {day.label}
            </span>
          ))}
        </div>
      </div>

      <div className="model-usage__footer">
        <ul className="usage-legend" aria-label="Model results in this period">
          {legend.map((item) => (
            <li key={item.key}>
              <span
                className={`usage-legend__dot usage-legend__dot--${item.tone}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
              <strong>{item.count}</strong>
            </li>
          ))}
        </ul>
        {screeningCount === 0 ? (
          <p className="model-usage__note">
            <Link to="/patient/screening" className="text-link">
              Start a screening
            </Link>{' '}
            to see your AI model usage here.
          </p>
        ) : null}
      </div>
    </>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const firstName = (user?.fullName || '').trim().split(/\s+/)[0] || 'there'
  const [screenings, setScreenings] = useState([])
  const [usageStatus, setUsageStatus] = useState('loading') // loading | ready | error
  const [usageError, setUsageError] = useState('')

  const loadUsage = useCallback(async (signal) => {
    setUsageStatus('loading')
    setUsageError('')
    try {
      const items = await screeningService.list({ limit: 100, signal })
      if (signal?.aborted) return
      setScreenings(items)
      setUsageStatus('ready')
    } catch (err) {
      if (signal?.aborted) return
      setUsageError(err?.message || 'Unable to load model usage. Please try again.')
      setUsageStatus('error')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadUsage(controller.signal)
    return () => controller.abort()
  }, [loadUsage])

  const usage = useMemo(() => buildUsage(screenings), [screenings])

  return (
    <div className="patient-page">
      <section className="patient-hero" aria-labelledby="patient-welcome-heading">
        <div className="patient-hero__text">
          <span className="patient-hero__badge">
            <SparklesIcon />
            AI-powered eye screening
          </span>
          <h2 id="patient-welcome-heading">Welcome back, {firstName}!</h2>
          <p>
            Your eye health at a glance. Complete a screening, review your reports, or ask
            SmartEye AI anything about your eyes.
          </p>
          <div className="patient-hero__actions">
            <Link to="/patient/assistant" className="btn btn--light">
              <SparklesIcon />
              Ask AI Assistant
            </Link>
            <Link to="/patient/reports" className="btn btn--ghost-light">
              <DocumentIcon />
              View Reports
            </Link>
          </div>
        </div>
        <div className="patient-hero__art" aria-hidden="true">
          <span className="patient-hero__ring patient-hero__ring--one" />
          <span className="patient-hero__ring patient-hero__ring--two" />
          <EyeIcon />
        </div>
      </section>

      <section aria-labelledby="quick-actions-heading">
        <div className="section-heading">
          <h3 id="quick-actions-heading">Quick actions</h3>
        </div>
        <div className="quick-grid">
          {QUICK_ACTIONS.map(({ to, icon: ActionIcon, title, text }) => (
            <Link key={to} to={to} className="quick-card">
              <span className="quick-card__icon">
                <ActionIcon />
              </span>
              <span className="quick-card__body">
                <strong>{title}</strong>
                <span>{text}</span>
              </span>
              <span className="quick-card__arrow" aria-hidden="true">
                <ChevronRightIcon />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="panel-card model-usage" aria-labelledby="model-usage-heading">
        <div className="panel-card__header model-usage__header">
          <div>
            <h3 id="model-usage-heading">Model usage</h3>
            <p>Your AI eye-screening activity over the last {USAGE_DAYS} days</p>
          </div>
          <span className="panel-card__badge">
            <ClockIcon />
            Last {USAGE_DAYS} days
          </span>
        </div>

        {usageStatus === 'loading' ? (
          <div className="model-usage__state" aria-busy="true">
            <Loader label="Loading model usage..." />
          </div>
        ) : null}

        {usageStatus === 'error' ? (
          <div className="model-usage__state" role="alert">
            <span className="empty-state__icon empty-state__icon--danger">
              <AlertIcon />
            </span>
            <p>{usageError}</p>
            <button type="button" className="btn btn--soft" onClick={() => loadUsage()}>
              Try Again
            </button>
          </div>
        ) : null}

        {usageStatus === 'ready' ? <UsageChart usage={usage} /> : null}
      </section>
    </div>
  )
}
