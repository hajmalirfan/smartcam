import { Suspense, lazy, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import Brand, { LogoMark } from '../common/Brand'
import {
  CameraIcon,
  DocumentIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  SparklesIcon,
  UserIcon,
} from '../common/icons'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
import LanguageSwitcher from '../common/LanguageSwitcher'
// The chat panel (and its large prompt/assistant code) loads on first open.
const AIChat = lazy(() => import('../common/AIChat'))

const NAV_ITEMS = [
  { to: '/patient', label: 'Dashboard', icon: HomeIcon, end: true },
  { to: '/patient/screening', label: 'New Screening', icon: CameraIcon },
  { to: '/patient/reports', label: 'Reports', icon: DocumentIcon },
  { to: '/patient/assistant', label: 'AI Assistant', icon: SparklesIcon },
  { to: '/patient/profile', label: 'Profile', icon: UserIcon },
]

const PAGE_TITLES = {
  '/patient': 'Dashboard',
  '/patient/screening': 'New Screening',
  '/patient/reports': 'Reports',
  '/patient/assistant': 'AI Assistant',
  '/patient/profile': 'Profile',
}

export function initialsFor(name, email) {
  const source = (name || email || 'P').trim()
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  const letters = parts.slice(0, 2).map((part) => part[0]).join('')
  return (letters || source[0] || 'P').toUpperCase()
}

/**
 * Shell for all signed-in patient pages: dark sidebar navigation, sticky top
 * bar, floating ChatGPT-style assistant and the routed page content.
 */
export default function PatientLayout() {
  const { user, logout } = useAuth()
  const { t } = useI18n()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)

  const isAssistantPage = location.pathname.startsWith('/patient/assistant')
  const pageTitle = location.pathname.startsWith('/patient/screening/')
    ? 'Screening Result'
    : PAGE_TITLES[location.pathname] || 'Patient Portal'
  const displayName = user?.fullName || user?.email?.split('@')[0] || 'Patient'
  const initials = initialsFor(user?.fullName, user?.email)

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  useEffect(() => {
    document.title = `${t(pageTitle)} · SmartEye`
  }, [pageTitle, t])

  // The floating chat panel is not needed on the dedicated assistant page.
  useEffect(() => {
    if (isAssistantPage) setChatOpen(false)
  }, [isAssistantPage])

  // Lock page scroll while the mobile navigation drawer is open.
  useEffect(() => {
    if (!sidebarOpen) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [sidebarOpen])

  return (
    <div className="patient-shell">
      <button
        type="button"
        className={`patient-sidebar-overlay${sidebarOpen ? ' is-visible' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-label={t('Close navigation menu')}
        tabIndex={sidebarOpen ? 0 : -1}
      />

      <aside
        className={`patient-sidebar${sidebarOpen ? ' is-open' : ''}`}
        aria-label={t('Patient navigation')}
      >
        <div className="patient-sidebar__brand">
          <Brand />
        </div>

        <p className="patient-sidebar__label">{t('Menu')}</p>

        <nav className="patient-nav" aria-label={t('Main')}>
          {NAV_ITEMS.map(({ to, label, icon: ItemIcon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `patient-nav__item${isActive ? ' is-active' : ''}`}
            >
              <span className="patient-nav__icon">
                <ItemIcon />
              </span>
              <span>{t(label)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="patient-sidebar__spacer" />

        <div className="patient-sidebar__lang">
          <span className="patient-sidebar__lang-label">{t('Language')}</span>
          <LanguageSwitcher tone="light" />
        </div>

        <div className="patient-sidebar__user">
          <span className="patient-avatar patient-avatar--sm" aria-hidden="true">
            {initials}
          </span>
          <div className="patient-sidebar__user-text">
            <strong title={displayName}>{displayName}</strong>
            <span title={user?.email || ''}>{user?.email || t('Signed in')}</span>
          </div>
        </div>

        <button type="button" className="patient-signout" onClick={logout}>
          <LogoutIcon />
          <span>{t('Sign Out')}</span>
        </button>
      </aside>

      <div className="patient-main">
        <header className="patient-topbar">
          <button
            type="button"
            className="patient-topbar__menu"
            onClick={() => {
              setChatOpen(false)
              setSidebarOpen(true)
            }}
            aria-label={t('Open navigation menu')}
            aria-expanded={sidebarOpen}
          >
            <MenuIcon />
          </button>

          <span className="patient-topbar__logo" aria-hidden="true">
            <LogoMark />
          </span>

          <div className="patient-topbar__title">
            <span>{t('Patient Portal')}</span>
            <h1>{t(pageTitle)}</h1>
          </div>

          <div className="patient-topbar__actions">
            <LanguageSwitcher />
            <NavLink
              to="/patient/profile"
              className="patient-avatar patient-avatar--top"
              aria-label={t('Open profile')}
              title={t('Profile')}
            >
              {initials}
            </NavLink>
          </div>
        </header>

        <main className="patient-content">
          <Outlet />
        </main>
      </div>

      {!isAssistantPage && !chatOpen && !sidebarOpen ? (
        <button
          type="button"
          className="ai-launcher"
          onClick={() => setChatOpen(true)}
          aria-label={t('Open SmartEye AI Assistant')}
          title="SmartEye AI"
        >
          <span className="ai-launcher__icon" aria-hidden="true">
            <LogoMark />
          </span>
        </button>
      ) : null}

      {!isAssistantPage && chatOpen ? (
        <Suspense fallback={null}>
          <AIChat variant="panel" onClose={() => setChatOpen(false)} />
        </Suspense>
      ) : null}
    </div>
  )
}
