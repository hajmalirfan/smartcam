import { Suspense, lazy, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import Brand, { LogoMark } from '../common/Brand'
import {
  DocumentIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  ShieldIcon,
  SparklesIcon,
  UserIcon,
} from '../common/icons'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
import LanguageSwitcher from '../common/LanguageSwitcher'
// The chat panel (and its large prompt/assistant code) loads on first open.
const AIChat = lazy(() => import('../common/AIChat'))
import { initialsFor } from '../../utils/format'

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: HomeIcon, end: true },
  { to: '/admin/users', label: 'Users', icon: UserIcon },
  { to: '/admin/screenings', label: 'Screenings', icon: DocumentIcon },
  { to: '/admin/assistant', label: 'AI Assistant', icon: SparklesIcon },
]

const PAGE_TITLES = {
  '/admin': 'Admin Dashboard',
  '/admin/users': 'User Management',
  '/admin/screenings': 'All Screenings',
  '/admin/assistant': 'AI Assistant',
}

/**
 * Shell for the administrator console: same dark sidebar / sticky top bar as
 * the patient portal, admin-only navigation, the floating admin AI assistant
 * and the routed page content.
 */
export default function AdminLayout() {
  const { user, logout } = useAuth()
  const { t } = useI18n()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)

  const isAssistantPage = location.pathname.startsWith('/admin/assistant')
  const pageTitle = PAGE_TITLES[location.pathname] || 'Admin Console'
  const displayName = user?.fullName || user?.full_name || user?.email?.split('@')[0] || 'Administrator'
  const email = user?.email || ''
  const initials = initialsFor(displayName, email)

  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  useEffect(() => {
    document.title = `${t(pageTitle)} · SmartEye Admin`
  }, [pageTitle, t])

  // The floating chat panel is not needed on the dedicated assistant page.
  useEffect(() => {
    if (isAssistantPage) setChatOpen(false)
  }, [isAssistantPage])

  useEffect(() => {
    if (!sidebarOpen) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [sidebarOpen])

  return (
    <div className="patient-shell admin-shell">
      <button
        type="button"
        className={`patient-sidebar-overlay${sidebarOpen ? ' is-visible' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-label={t('Close navigation menu')}
        tabIndex={sidebarOpen ? 0 : -1}
      />

      <aside
        className={`patient-sidebar${sidebarOpen ? ' is-open' : ''}`}
        aria-label={t('Administrator navigation')}
      >
        <div className="patient-sidebar__brand">
          <Brand />
        </div>

        <p className="patient-sidebar__label">{t('Administration')}</p>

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
            <span title={email}>{email || t('Administrator')}</span>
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
            <span>{t('Admin Console')}</span>
            <h1>{t(pageTitle)}</h1>
          </div>

          <div className="patient-topbar__actions">
            <LanguageSwitcher />
            <span className="admin-topbar__badge">
              <ShieldIcon />
              {t('Administrator')}
            </span>
            <span
              className="patient-avatar patient-avatar--top"
              title={displayName}
              aria-hidden="true"
            >
              {initials}
            </span>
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
          onClick={() => {
            setSidebarOpen(false)
            setChatOpen(true)
          }}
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
          <AIChat variant="panel" audience="admin" onClose={() => setChatOpen(false)} />
        </Suspense>
      ) : null}
    </div>
  )
}
