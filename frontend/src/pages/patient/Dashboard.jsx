import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Loader from '../../components/common/Loader'
import { LogoMark } from '../../components/common/Brand'
import {
  AlertIcon,
  ChevronRightIcon,
  ClockIcon,
  DocumentIcon,
  SparklesIcon,
  UserIcon,
} from '../../components/common/icons'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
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

function buildUsage(screenings, locale) {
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
      label: date.toLocaleDateString(locale, { weekday: 'short' }),
      fullLabel: date.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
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
  const { t } = useI18n()
  const { days, axisMax, ticks, legend, screeningCount, analysedCount, averageConfidence, topResult, topCount } = usage
  const hasActivity = days.some((day) => day.total > 0)

  const daySummary = days
    .map(
      (day) => `${day.fullLabel}, ${day.total} ${t(day.total === 1 ? 'screening' : 'screenings')}`,
    )
    .join('; ')
  const chartLabel = t('AI model usage over the last {days} days: {summary}.', {
    days: USAGE_DAYS,
    summary: daySummary,
  })

  const stats = [
    {
      label: t('AI analyses'),
      value: String(analysedCount),
      hint: t(
        screeningCount === 1
          ? '{count} screening in {days} days'
          : '{count} screenings in {days} days',
        { count: screeningCount, days: USAGE_DAYS },
      ),
    },
    {
      label: t('Avg. confidence'),
      value: averageConfidence === null ? '—' : `${averageConfidence}%`,
      hint: averageConfidence === null ? t('No analysed images yet') : t('Across analysed images'),
    },
    {
      label: t('Top result'),
      value: topResult ? t(topResult) : '—',
      hint: topResult
        ? t(
            analysedCount === 1
              ? '{count} of {total} analysis'
              : '{count} of {total} analyses',
            { count: topCount, total: analysedCount },
          )
        : t('No model results yet'),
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
                    title={`${day.fullLabel}: ${t(
                      day.total === 1 ? '{count} screening' : '{count} screenings',
                      { count: day.total },
                    )}`}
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
              <span>{t('No screening activity in the last {days} days', { days: USAGE_DAYS })}</span>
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
        <ul className="usage-legend" aria-label={t('Model results in this period')}>
          {legend.map((item) => (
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
        {screeningCount === 0 ? (
          <p className="model-usage__note">
            <Link to="/patient/screening" className="text-link">
              {t('Start a screening')}
            </Link>{' '}
            {t('to see your AI model usage here.')}
          </p>
        ) : null}
      </div>
    </>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { t, locale } = useI18n()
  const firstName = (user?.fullName || '').trim().split(/\s+/)[0] || ''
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

  const usage = useMemo(() => buildUsage(screenings, locale), [screenings, locale])

  return (
    <div className="patient-page">
      <section className="patient-hero" aria-labelledby="patient-welcome-heading">
        <div className="patient-hero__text">
          <span className="patient-hero__badge">
            <SparklesIcon />
            {t('AI-powered eye screening')}
          </span>
          <h2 id="patient-welcome-heading">
            {t('Welcome back, {name}!', { name: firstName || t('there') })}
          </h2>
          <p>
            {t(
              'Your eye health at a glance. Complete a screening, review your reports, or ask SmartEye AI anything about your eyes.',
            )}
          </p>
          <div className="patient-hero__actions">
            <Link to="/patient/reports" className="btn btn--ghost-light">
              <DocumentIcon />
              {t('View Reports')}
            </Link>
          </div>
        </div>
        <div className="patient-hero__art" aria-hidden="true">
          <span className="patient-hero__ring patient-hero__ring--one" />
          <span className="patient-hero__ring patient-hero__ring--two" />
          <LogoMark />
        </div>
      </section>

      <section aria-labelledby="quick-actions-heading">
        <div className="section-heading">
          <h3 id="quick-actions-heading">{t('Quick actions')}</h3>
        </div>
        <div className="quick-grid">
          {QUICK_ACTIONS.map(({ to, icon: ActionIcon, title, text }) => (
            <Link key={to} to={to} className="quick-card">
              <span className="quick-card__icon">
                <ActionIcon />
              </span>
              <span className="quick-card__body">
                <strong>{t(title)}</strong>
                <span>{t(text)}</span>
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
            <h3 id="model-usage-heading">{t('Model usage')}</h3>
            <p>
              {t('Your AI eye-screening activity over the last {days} days', { days: USAGE_DAYS })}
            </p>
          </div>
          <span className="panel-card__badge">
            <ClockIcon />
            {t('Last {days} days', { days: USAGE_DAYS })}
          </span>
        </div>

        {usageStatus === 'loading' ? (
          <div className="model-usage__state" aria-busy="true">
            <Loader label={t('Loading model usage...')} />
          </div>
        ) : null}

        {usageStatus === 'error' ? (
          <div className="model-usage__state" role="alert">
            <span className="empty-state__icon empty-state__icon--danger">
              <AlertIcon />
            </span>
            <p>{t(usageError)}</p>
            <button type="button" className="btn btn--soft" onClick={() => loadUsage()}>
              {t('Try Again')}
            </button>
          </div>
        ) : null}

        {usageStatus === 'ready' ? <UsageChart usage={usage} /> : null}
      </section>
    </div>
  )
}
