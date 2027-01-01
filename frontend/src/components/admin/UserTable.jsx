import { useI18n } from '../../i18n/LanguageContext'
import { formatDate, initialsFor } from '../../utils/format'

export default function UserTable({ users, onToggle, busyId, currentUserId }) {
  const { t } = useI18n()
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">{t('User')}</th>
            <th scope="col">{t('Role')}</th>
            <th scope="col">{t('Status')}</th>
            <th scope="col">{t('Screenings')}</th>
            <th scope="col">{t('Joined')}</th>
            <th scope="col" className="admin-table__actions">
              {t('Action')}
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
                      <strong>{user.full_name || t('Unnamed user')}</strong>
                      <span>{user.email}</span>
                    </div>
                  </div>
                </td>
                <td data-label={t('Role')}>
                  <span className={`badge ${user.role === 'admin' ? 'badge--violet' : 'badge--blue'}`}>
                    {user.role === 'admin' ? t('Administrator') : t('Patient')}
                  </span>
                </td>
                <td data-label={t('Status')}>
                  <span className={`badge ${user.is_active ? 'badge--green' : 'badge--slate'}`}>
                    {user.is_active ? t('Active') : t('Inactive')}
                  </span>
                </td>
                <td data-label={t('Screenings')}>{user.screening_count}</td>
                <td data-label={t('Joined')}>{formatDate(user.created_at)}</td>
                <td className="admin-table__actions">
                  {isSelf ? (
                    <span className="admin-table__self">{t('Current account')}</span>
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
                      {busy
                        ? t('Saving...')
                        : user.is_active
                          ? t('Deactivate')
                          : t('Activate')}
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
