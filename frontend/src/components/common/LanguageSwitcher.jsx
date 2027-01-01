import { useI18n } from '../../i18n/LanguageContext'
import { GlobeIcon } from './icons'

/**
 * Compact English / Tamil toggle. `tone="light"` is meant for dark surfaces.
 */
export default function LanguageSwitcher({ tone = 'dark', className = '' }) {
  const { language, setLanguage, t } = useI18n()

  return (
    <div
      className={`lang-switch lang-switch--${tone}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={t('Language')}
    >
      <GlobeIcon className="lang-switch__globe" />
      <button
        type="button"
        className={`lang-switch__option${language === 'en' ? ' is-active' : ''}`}
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        title={t('Switch to English')}
      >
        {t('English')}
      </button>
      <span className="lang-switch__divider" aria-hidden="true" />
      <button
        type="button"
        className={`lang-switch__option${language === 'ta' ? ' is-active' : ''}`}
        onClick={() => setLanguage('ta')}
        aria-pressed={language === 'ta'}
        title={t('Switch to Tamil')}
        lang="ta"
      >
        {t('Tamil')}
      </button>
    </div>
  )
}
