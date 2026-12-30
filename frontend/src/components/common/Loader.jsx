export default function Loader({ label = 'Loading...', fullPage = false }) {
  return (
    <div
      className={fullPage ? 'loader loader--full' : 'loader'}
      role="status"
      aria-live="polite"
    >
      <span className="loader__spinner" aria-hidden="true" />
      <span className="loader__label">{label}</span>
    </div>
  )
}
