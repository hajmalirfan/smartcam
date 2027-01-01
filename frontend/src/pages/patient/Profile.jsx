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
import { useI18n } from '../../i18n/LanguageContext'

function formatDate(value, locale, fallback) {
  if (!value) return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
}

function roleLabel(role) {
  if (role === 'admin') return 'Administrator'
  if (role === 'patient') return 'Patient'
  return role || 'Patient'
}

export default function Profile() {
  const { user, logout } = useAuth()
  const { t, locale } = useI18n()
  const displayName = user?.fullName || t('SmartEye Patient')
  const initials = initialsFor(user?.fullName, user?.email)
  const active = user?.isActive !== false

  const details = [
    { label: t('Full name'), value: user?.fullName || t('Not provided') },
    { label: t('Email address'), value: user?.email || t('Not available') },
    { label: t('Account role'), value: t(roleLabel(user?.role)) },
    { label: t('Account ID'), value: user?.id != null ? `#${user.id}` : t('Not available') },
    { label: t('Member since'), value: formatDate(user?.createdAt, locale, t('Not available')) },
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
                    {t(roleLabel(user?.role))}
                  </span>
                  <span className={`badge ${active ? 'badge--green' : 'badge--red'}`}>
                    <CheckCircleIcon />
                    {active ? t('Active account') : t('Inactive account')}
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
                <h3 id="profile-privacy-heading">{t('Privacy & security')}</h3>
                <p>{t('How your health information is handled')}</p>
              </div>
              <span className="panel-card__badge">
                <ShieldIcon />
                {t('Protected')}
              </span>
            </div>
            <ul className="tips-list">
              <li>
                <span className="tips-list__dot" aria-hidden="true" />
                <span>{t('Your screening reports are linked only to your account.')}</span>
              </li>
              <li>
                <span className="tips-list__dot" aria-hidden="true" />
                <span>{t('Sign out on shared devices to end your session securely.')}</span>
              </li>
              <li>
                <span className="tips-list__dot" aria-hidden="true" />
                <span>{t('Password reset is managed by your SmartEye administrator.')}</span>
              </li>
            </ul>
          </section>

          <section className="panel-card profile-links" aria-labelledby="profile-shortcuts-heading">
            <h3 id="profile-shortcuts-heading">{t('Shortcuts')}</h3>
            <Link to="/patient/reports" className="profile-link">
              <span className="profile-link__icon">
                <DocumentIcon />
              </span>
              <span>
                <strong>{t('Reports')}</strong>
                <small>{t('View your screening reports')}</small>
              </span>
            </Link>
            <Link to="/patient/assistant" className="profile-link">
              <span className="profile-link__icon">
                <SparklesIcon />
              </span>
              <span>
                <strong>SmartEye AI</strong>
                <small>{t('Ask an eye-health question')}</small>
              </span>
            </Link>
            <button type="button" className="btn btn--danger-outline" onClick={logout}>
              <LogoutIcon />
              {t('Sign Out')}
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
