import { useI18n } from '../../i18n/LanguageContext'
import { LogoMark } from './Brand'

export default function Loader({ label = 'Loading...', fullPage = false }) {
  const { t } = useI18n()
  return (
    <div
      className={fullPage ? 'loader loader--full' : 'loader'}
      role="status"
      aria-live="polite"
    >
      {fullPage ? (
        <span className="loader__brand">
          <LogoMark />
        </span>
      ) : null}
      <span className="loader__row">
        <span className="loader__spinner" aria-hidden="true" />
        <span className="loader__label">{t(label)}</span>
      </span>
    </div>
  )
}
