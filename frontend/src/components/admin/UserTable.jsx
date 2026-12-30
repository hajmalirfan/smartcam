import { formatDate, initialsFor } from '../../utils/format'

export default function UserTable({ users, onToggle, busyId, currentUserId }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">User</th>
            <th scope="col">Role</th>
            <th scope="col">Status</th>
            <th scope="col">Screenings</th>
            <th scope="col">Joined</th>
            <th scope="col" className="admin-table__actions">
              Action
            </th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => {
            const isSelf = user.id === currentUserId
            const busy = busyId === user.id
            return (
              <tr key={user.id}>
                <td>
                  <div className="admin-table__user">
                    <span className="admin-avatar" aria-hidden="true">
                      {initialsFor(user.full_name, user.email)}
                    </span>
                    <div>
                      <strong>{user.full_name || 'Unnamed user'}</strong>
                      <span>{user.email}</span>
                    </div>
                  </div>
                </td>
                <td>
                  <span className={`badge ${user.role === 'admin' ? 'badge--violet' : 'badge--blue'}`}>
                    {user.role === 'admin' ? 'Administrator' : 'Patient'}
                  </span>
                </td>
                <td>
                  <span className={`badge ${user.is_active ? 'badge--green' : 'badge--slate'}`}>
                    {user.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>{user.screening_count}</td>
                <td>{formatDate(user.created_at)}</td>
                <td className="admin-table__actions">
                  {isSelf ? (
                    <span className="admin-table__self">Current account</span>
                  ) : (
                    <button
                      type="button"
                      className={`btn ${user.is_active ? 'btn--danger-outline' : 'btn--soft'}`}
                      onClick={() => onToggle(user)}
                      disabled={busy}
                      aria-busy={busy}
                    >
                      {busy ? (
                        <span className="spinner" aria-hidden="true" />
                      ) : null}
                      {busy ? 'Saving...' : user.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
