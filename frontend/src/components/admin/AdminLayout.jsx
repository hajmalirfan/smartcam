import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import Brand from '../common/Brand'
import {
  DocumentIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  ShieldIcon,
  UserIcon,
} from '../common/icons'
import { useAuth } from '../../context/AuthContext'
import { initialsFor } from '../../utils/format'

const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: HomeIcon, end: true },
  { to: '/admin/users', label: 'Users', icon: UserIcon },
  { to: '/admin/screenings', label: 'Screenings', icon: DocumentIcon },
]

const PAGE_TITLES = {
  '/admin': 'Admin Dashboard',
  '/admin/users': 'User Management',
  '/admin/screenings': 'All Screenings',
}

/**
 * Shell for the administrator console: same dark sidebar / sticky top bar as
 * the patient portal, with admin-only navigation and no patient AI chat.
 */
export default function AdminLayout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const pageTitle = PAGE_TITLES[location.pathname] || 'Admin Console'
  const displayName = user?.fullName || user?.full_name || user?.email?.split('@')[0] || 'Administrator'
  const email = user?.email || ''
  const initials = initialsFor(displayName, email)

  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  useEffect(() => {
    document.title = `${pageTitle} · SmartEye Admin`
  }, [pageTitle])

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
        aria-label="Close navigation menu"
        tabIndex={sidebarOpen ? 0 : -1}
      />

      <aside
        className={`patient-sidebar${sidebarOpen ? ' is-open' : ''}`}
        aria-label="Administrator navigation"
      >
        <div className="patient-sidebar__brand">
          <Brand tagline={false} tone="light" />
        </div>

        <p className="patient-sidebar__label">Administration</p>

        <nav className="patient-nav" aria-label="Main">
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
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="patient-sidebar__spacer" />

        <div className="patient-sidebar__user">
          <span className="patient-avatar patient-avatar--sm" aria-hidden="true">
            {initials}
          </span>
          <div className="patient-sidebar__user-text">
            <strong title={displayName}>{displayName}</strong>
            <span title={email}>{email || 'Administrator'}</span>
          </div>
        </div>

        <button type="button" className="patient-signout" onClick={logout}>
          <LogoutIcon />
          <span>Sign Out</span>
        </button>
      </aside>

      <div className="patient-main">
        <header className="patient-topbar">
          <button
            type="button"
            className="patient-topbar__menu"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={sidebarOpen}
          >
            <MenuIcon />
          </button>

          <div className="patient-topbar__title">
            <span>Admin Console</span>
            <h1>{pageTitle}</h1>
          </div>

          <div className="patient-topbar__actions">
            <span className="admin-topbar__badge">
              <ShieldIcon />
              Administrator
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
    </div>
  )
}
