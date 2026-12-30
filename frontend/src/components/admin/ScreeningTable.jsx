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
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Patient</th>
            <th scope="col">AI result</th>
            <th scope="col">Confidence</th>
            <th scope="col">Decision</th>
            <th scope="col">Review</th>
            <th scope="col">Date</th>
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
                      <strong>{item.patient_name || 'Unnamed patient'}</strong>
                      <span>{item.patient_email}</span>
                    </div>
                  </div>
                </td>
                <td>
                  {item.predicted_class_label ? (
                    <span className="admin-table__result">{item.predicted_class_label}</span>
                  ) : (
                    <span className="admin-table__muted">Not analysed</span>
                  )}
                </td>
                <td>{formatPercent(item.confidence)}</td>
                <td>
                  <span className={`badge ${decision.className}`}>{decision.label}</span>
                </td>
                <td>
                  {review ? (
                    <span className={`badge ${review.className}`}>{review.label}</span>
                  ) : (
                    <span className="admin-table__muted">—</span>
                  )}
                </td>
                <td className="admin-table__date">{formatDateTime(item.created_at)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
