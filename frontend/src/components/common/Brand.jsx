import { useI18n } from '../../i18n/LanguageContext'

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
 * Square SmartEye logo mark (phone + eye + shield) cut from the brand
 * artwork. Size and corner radius are controlled by the parent CSS class.
 */
export function LogoMark({ className = '', alt = '' }) {
  return (
    <img
      src="/logo-mark.webp"
      alt={alt}
      aria-hidden={alt ? undefined : 'true'}
      draggable="false"
      width="256"
      height="256"
      decoding="async"
      className={`logo-mark${className ? ` ${className}` : ''}`}
    />
  )
}

/**
 * SmartEye brand lockup: the full logo artwork with wordmark, tagline and
 * sparkle. Sizing is controlled by the surrounding layout CSS.
 */
export default function Brand({ className = '' }) {
  const { t } = useI18n()
  return (
    <div className={`brand${className ? ` ${className}` : ''}`}>
      <img
        src="/logo-full.webp"
        alt={t('SmartEye — AI-Powered Eye Screening')}
        className="brand-logo"
        draggable="false"
        width="720"
        height="482"
        fetchpriority="high"
        decoding="async"
      />
    </div>
  )
}
