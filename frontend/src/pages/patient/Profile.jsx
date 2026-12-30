import { Link } from 'react-router-dom'
import {
  CheckCircleIcon,
  DocumentIcon,
  LogoutIcon,
  ShieldIcon,
  SparklesIcon,
  UserIcon,
} from '../../components/common/icons'
import { initialsFor } from '../../components/patient/PatientLayout'
import { useAuth } from '../../context/AuthContext'

function formatDate(value) {
  if (!value) return 'Not available'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
}

function roleLabel(role) {
  if (role === 'admin') return 'Administrator'
  if (role === 'patient') return 'Patient'
  return role || 'Patient'
}

export default function Profile() {
  const { user, logout } = useAuth()
  const displayName = user?.fullName || 'SmartEye Patient'
  const initials = initialsFor(user?.fullName, user?.email)
  const active = user?.isActive !== false

  const details = [
    { label: 'Full name', value: user?.fullName || 'Not provided' },
    { label: 'Email address', value: user?.email || 'Not available' },
    { label: 'Account role', value: roleLabel(user?.role) },
    { label: 'Account ID', value: user?.id != null ? `#${user.id}` : 'Not available' },
    { label: 'Member since', value: formatDate(user?.createdAt) },
  ]

  return (
    <div className="patient-page">
      <div className="profile-grid">
        <section className="profile-card" aria-labelledby="profile-name-heading">
          <div className="profile-card__cover" aria-hidden="true">
            <span className="profile-card__cover-orb profile-card__cover-orb--one" />
            <span className="profile-card__cover-orb profile-card__cover-orb--two" />
          </div>
          <div className="profile-card__body">
            <div className="profile-card__identity">
              <span className="patient-avatar patient-avatar--xl" aria-hidden="true">
                {initials}
              </span>
              <div>
                <h2 id="profile-name-heading">{displayName}</h2>
                <p>{user?.email}</p>
                <div className="badge-row">
                  <span className="badge badge--blue">
                    <UserIcon />
                    {roleLabel(user?.role)}
                  </span>
                  <span className={`badge ${active ? 'badge--green' : 'badge--red'}`}>
                    <CheckCircleIcon />
                    {active ? 'Active account' : 'Inactive account'}
                  </span>
                </div>
              </div>
            </div>

            <dl className="profile-details">
              {details.map(({ label, value }) => (
                <div key={label} className="profile-details__row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <div className="profile-side">
          <section className="panel-card" aria-labelledby="profile-privacy-heading">
            <div className="panel-card__header">
              <div>
                <h3 id="profile-privacy-heading">Privacy &amp; security</h3>
                <p>How your health information is handled</p>
              </div>
              <span className="panel-card__badge">
                <ShieldIcon />
                Protected
              </span>
            </div>
            <ul className="tips-list">
              <li>
                <span className="tips-list__dot" aria-hidden="true" />
                <span>Your screening reports are linked only to your account.</span>
              </li>
              <li>
                <span className="tips-list__dot" aria-hidden="true" />
                <span>Sign out on shared devices to end your session securely.</span>
              </li>
              <li>
                <span className="tips-list__dot" aria-hidden="true" />
                <span>Password reset is managed by your SmartEye administrator.</span>
              </li>
            </ul>
          </section>

          <section className="panel-card profile-links" aria-labelledby="profile-shortcuts-heading">
            <h3 id="profile-shortcuts-heading">Shortcuts</h3>
            <Link to="/patient/reports" className="profile-link">
              <span className="profile-link__icon">
                <DocumentIcon />
              </span>
              <span>
                <strong>Reports</strong>
                <small>View your screening reports</small>
              </span>
            </Link>
            <Link to="/patient/assistant" className="profile-link">
              <span className="profile-link__icon">
                <SparklesIcon />
              </span>
              <span>
                <strong>SmartEye AI</strong>
                <small>Ask an eye-health question</small>
              </span>
            </Link>
            <button type="button" className="btn btn--danger-outline" onClick={logout}>
              <LogoutIcon />
              Sign Out
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
