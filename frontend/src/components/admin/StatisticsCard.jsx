export default function StatisticsCard({ icon: StatIcon, label, value, hint, tone = 'blue' }) {
  return (
    <article className={`admin-stat admin-stat--${tone}`}>
      <div className="admin-stat__top">
        <span className="admin-stat__label">{label}</span>
        <span className="admin-stat__icon" aria-hidden="true">
          <StatIcon />
        </span>
      </div>
      <strong className="admin-stat__value">{value}</strong>
      {hint ? <span className="admin-stat__hint">{hint}</span> : null}
    </article>
  )
}
