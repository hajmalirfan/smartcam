import { Link } from 'react-router-dom'
import {
  ChevronRightIcon,
  DocumentIcon,
  EyeIcon,
  ShieldIcon,
  SparklesIcon,
  UserIcon,
} from '../../components/common/icons'
import { useAuth } from '../../context/AuthContext'

const EYE_TIPS = [
  'Follow the 20-20-20 rule: every 20 minutes, look 20 feet away for 20 seconds.',
  'Wear UV-protective sunglasses when you are outdoors.',
  'Keep blood sugar and blood pressure in check — both affect eye health.',
  'Book a routine eye check-up at least once a year.',
]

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

export default function Dashboard() {
  const { user } = useAuth()
  const firstName = (user?.fullName || '').trim().split(/\s+/)[0] || 'there'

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

      <div className="dashboard-grid">
        <section className="panel-card" aria-labelledby="recent-reports-heading">
          <div className="panel-card__header">
            <div>
              <h3 id="recent-reports-heading">Recent reports</h3>
              <p>Your latest screening results</p>
            </div>
            <Link to="/patient/reports" className="text-link">
              View all
            </Link>
          </div>
          <div className="empty-state empty-state--compact">
            <span className="empty-state__icon">
              <DocumentIcon />
            </span>
            <h4>No reports yet</h4>
            <p>
              Once you complete an eye screening, your AI report and recommendations will show up
              here.
            </p>
            <Link to="/patient/assistant" className="btn btn--soft">
              <SparklesIcon />
              Ask AI what to expect
            </Link>
          </div>
        </section>

        <section className="panel-card" aria-labelledby="eye-tips-heading">
          <div className="panel-card__header">
            <div>
              <h3 id="eye-tips-heading">Eye care tips</h3>
              <p>Small habits, healthier eyes</p>
            </div>
            <span className="panel-card__badge">
              <ShieldIcon />
              Daily care
            </span>
          </div>
          <ul className="tips-list">
            {EYE_TIPS.map((tip) => (
              <li key={tip}>
                <span className="tips-list__dot" aria-hidden="true" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
