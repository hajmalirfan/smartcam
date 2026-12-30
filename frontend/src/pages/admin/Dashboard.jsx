import Brand from '../../components/common/Brand'
import { useAuth } from '../../context/AuthContext'

/**
 * Temporary landing screen for administrators after login.
 * The full admin dashboard will replace this page.
 */
export default function Dashboard() {
  const { user, logout } = useAuth()

  return (
    <main className="placeholder-page">
      <section className="login-card placeholder-card" aria-labelledby="admin-dashboard-heading">
        <Brand />
        <span className="placeholder-badge">Administrator</span>
        <h1 id="admin-dashboard-heading">Admin Dashboard</h1>
        <p>
          Welcome{user?.fullName ? `, ${user.fullName}` : ''}. You are signed in
          {user?.email ? ` as ${user.email}` : ''}. User management, screening activity and model
          monitoring will appear here.
        </p>
        <button type="button" className="submit-button" onClick={logout}>
          Sign Out
        </button>
      </section>
    </main>
  )
}
