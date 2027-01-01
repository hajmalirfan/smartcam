import { useI18n } from '../../i18n/LanguageContext'
import { formatDateTime, formatPercent } from '../../utils/format'

const DECISION_META = {
  accept: { label: 'Accepted', className: 'badge--green' },
  review: { label: 'Human review', className: 'badge--amber' },
  reject: { label: 'Rejected', className: 'badge--red' },
}

const REVIEW_STATUS_META = {
  pending: { label: 'Pending review', className: 'badge--amber' },
  completed: { label: 'Reviewed', className: 'badge--green' },
}

export default function ScreeningTable({ items }) {
  const { t, bt } = useI18n()
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">{t('Patient')}</th>
            <th scope="col">{t('AI result')}</th>
            <th scope="col">{t('Confidence')}</th>
            <th scope="col">{t('Decision')}</th>
            <th scope="col">{t('Review')}</th>
            <th scope="col">{t('Date')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const decision = DECISION_META[item.decision] || {
              label: item.decision_label || item.decision,
              className: 'badge--slate',
            }
            const review = REVIEW_STATUS_META[item.review_status]
            return (
              <tr key={item.id}>
                <td>
                  <div className="admin-table__user admin-table__user--plain">
                    <div>
                      <strong>{item.patient_name || t('Unnamed patient')}</strong>
                      <span>{item.patient_email}</span>
                    </div>
                  </div>
                </td>
                <td data-label={t('AI result')}>
                  {item.predicted_class_label ? (
                    <span className="admin-table__result">{bt(item.predicted_class_label)}</span>
                  ) : (
                    <span className="admin-table__muted">{t('Not analysed')}</span>
                  )}
                </td>
                <td data-label={t('Confidence')}>{formatPercent(item.confidence)}</td>
                <td data-label={t('Decision')}>
                  <span className={`badge ${decision.className}`}>{bt(decision.label)}</span>
                </td>
                <td data-label={t('Review')}>
                  {review ? (
                    <span className={`badge ${review.className}`}>{t(review.label)}</span>
                  ) : (
                    <span className="admin-table__muted">—</span>
                  )}
                </td>
                <td className="admin-table__date" data-label={t('Date')}>
                  {formatDateTime(item.created_at)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
