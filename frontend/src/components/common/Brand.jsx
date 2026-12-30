export function EyeMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M2.2 12c2.3-4.2 5.8-6.4 9.8-6.4s7.5 2.2 9.8 6.4c-2.3 4.2-5.8 6.4-9.8 6.4S4.5 16.2 2.2 12Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3.1" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" />
    </svg>
  )
}

/**
 * SmartEye brand lockup: eye mark + wordmark + tagline.
 * `tone="light"` inverts the colours for dark surfaces.
 */
export default function Brand({ tagline = true, tone = 'dark' }) {
  return (
    <div className={`brand brand--${tone}`}>
      <span className="brand-mark">
        <EyeMark />
      </span>
      <span className="brand-text">
        <span className="brand-name">
          Smart<span>Eye</span>
        </span>
        {tagline ? <span className="brand-tagline">AI-Powered Eye Screening</span> : null}
      </span>
    </div>
  )
}
