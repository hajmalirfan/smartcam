import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import ScreeningUploader from '../../components/patient/ScreeningUploader'
import { useI18n } from '../../i18n/LanguageContext'

export default function NewScreening() {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const action = searchParams.get('action')

  // Clear ?action=... once handled so a refresh or Back does not reopen it.
  const clearAction = useCallback(() => {
    if (!searchParams.has('action')) return
    const next = new URLSearchParams(searchParams)
    next.delete('action')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  return (
    <div className="patient-page">
      <div className="page-heading">
        <div>
          <h2>{t('New Eye Screening')}</h2>
          <p>
            {t(
              'Capture a close-up of one eye or upload a JPG, PNG or PDF. SmartEye checks image quality, classifies the eye and tells you what to do next.',
            )}
          </p>
        </div>
      </div>

      <section className="panel-card">
        <ScreeningUploader autoAction={action} onAutoActionHandled={clearAction} />
      </section>
    </div>
  )
}
