import { useCallback, useEffect, useState } from 'react'
import Loader from '../../components/common/Loader'
import UserTable from '../../components/admin/UserTable'
import { AlertIcon, UserIcon } from '../../components/common/icons'
import { useAuth } from '../../context/AuthContext'
import { adminService } from '../../services/adminService'

export default function Users() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState([])
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const loadUsers = useCallback(
    async (signal) => {
      setStatus('loading')
      setError('')
      try {
        const items = await adminService.listUsers({ search: query, signal })
        if (signal?.aborted) return
        setUsers(items)
        setStatus('ready')
      } catch (err) {
        if (signal?.aborted) return
        setError(err?.message || 'Unable to load users. Please try again.')
        setStatus('error')
      }
    },
    [query],
  )

  useEffect(() => {
    const controller = new AbortController()
    loadUsers(controller.signal)
    return () => controller.abort()
  }, [loadUsers])

  function handleSearch(event) {
    event.preventDefault()
    const next = searchInput.trim()
    if (next === query) loadUsers()
    else setQuery(next)
  }

  async function handleToggle(target) {
    if (busyId !== null) return
    setBusyId(target.id)
    setActionError('')
    try {
      const updated = await adminService.updateUserStatus(target.id, !target.is_active)
      setUsers((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setActionError(err?.message || 'The account status could not be updated.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="patient-page admin-page">
      <div className="page-heading">
        <div>
          <h2>Users</h2>
          <p>Review patient and administrator accounts, and control who can sign in.</p>
        </div>
        {status === 'ready' ? (
          <span className="count-pill">
            {users.length} {users.length === 1 ? 'user' : 'users'}
          </span>
        ) : null}
      </div>

      {actionError ? (
        <div className="form-alert form-alert--error" role="alert">
          <AlertIcon />
          <span>{actionError}</span>
        </div>
      ) : null}

      <section className="panel-card" aria-labelledby="admin-users-heading">
        <div className="panel-card__header">
          <div>
            <h3 id="admin-users-heading">All accounts</h3>
            <p>Deactivated accounts cannot sign in until they are reactivated.</p>
          </div>
        </div>

        <form className="admin-toolbar" onSubmit={handleSearch} role="search">
          <div className="admin-toolbar__filters">
            <input
              type="search"
              className="admin-input"
              placeholder="Search by name or email"
              aria-label="Search users by name or email"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <button type="submit" className="btn btn--soft">
              Search
            </button>
          </div>
        </form>

        {status === 'loading' ? (
          <div className="admin-table-state" aria-busy="true">
            <Loader label="Loading users..." />
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="empty-state" role="alert">
            <span className="empty-state__icon empty-state__icon--danger">
              <AlertIcon />
            </span>
            <h4>Could not load users</h4>
            <p>{error}</p>
            <div className="empty-state__actions">
              <button type="button" className="btn btn--primary" onClick={() => loadUsers()}>
                Try Again
              </button>
            </div>
          </div>
        ) : null}

        {status === 'ready' && users.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state__icon">
              <UserIcon />
            </span>
            <h4>No users found</h4>
            <p>
              {query
                ? `No account matches “${query}”. Try a different name or email.`
                : 'Registered accounts will appear here.'}
            </p>
          </div>
        ) : null}

        {status === 'ready' && users.length > 0 ? (
          <UserTable
            users={users}
            onToggle={handleToggle}
            busyId={busyId}
            currentUserId={currentUser?.id}
          />
        ) : null}
      </section>
    </div>
  )
}
