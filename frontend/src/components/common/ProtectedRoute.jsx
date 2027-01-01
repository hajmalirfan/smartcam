import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
import Loader from './Loader'

/**
 * Guards nested routes for authenticated users only.
 * When `allowedRoles` is given, the server-provided user role must be included.
 * Unauthenticated visitors are sent to /login; authenticated users who lack the
 * role are sent to the home screen for their own role.
 */
export default function ProtectedRoute({ allowedRoles }) {
  const { user, initializing } = useAuth()
  const { t } = useI18n()
  const location = useLocation()

  if (initializing) {
    return <Loader fullPage label={t('Checking your session...')} />
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    )
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallback = user.role === 'admin' ? '/admin' : '/patient'
    return <Navigate to={fallback} replace />
  }

  return <Outlet />
}
