import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertIcon,
  CameraIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeIcon,
  LockIcon,
  UploadIcon,
} from '../common/icons'
import { screeningService } from '../../services/screeningService'
import { useI18n } from '../../i18n/LanguageContext'
import {
  UPLOAD_ACCEPT_ATTR,
  isPdfFile,
  validateImageFile,
} from '../../utils/imageUpload'
// Camera + MediaPipe eye guide code is only downloaded when the camera is opened.
const CameraCapture = lazy(() => import('./CameraCapture'))
import ImagePreview from './ImagePreview'

const ANALYSIS_STEPS = [
  'Image quality check — sharpness, brightness, eye detection, open eye',
  'AI classification — Normal, Cataract or Pterygium',
  'Confidence decision — ACCEPT, specialist review or REJECT',
]

// The backend runs the whole pipeline in one request, so the step list is
// advanced on a light timer until the real response arrives.
const STEP_DELAYS_MS = [250, 900, 1700]

/**
 * Two patient actions — open the device camera or upload a JPG / PNG / PDF —
 * followed by preview and the four-stage screening pipeline (POST /screenings).
 * A camera photo is sent straight to the pipeline as soon as the patient
 * confirms it with "Use Photo"; the finished result opens on its own page.
 */
export default function ScreeningUploader({ autoAction = null, onAutoActionHandled }) {
  const navigate = useNavigate()
  const { t } = useI18n()
  const [selected, setSelected] = useState(null) // { file, source, previewUrl }
  const [error, setError] = useState('')
  const [analyseState, setAnalyseState] = useState('idle') // 'idle' | 'analysing'
  const [activeStep, setActiveStep] = useState(0)
  const [cameraOpen, setCameraOpen] = useState(false)

  const fileInputRef = useRef(null)
  const previewUrlRef = useRef(null)
  const handledActionRef = useRef(null)
  const requestRef = useRef(null)
  const timersRef = useRef([])
  const mountedRef = useRef(true)

  const releasePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
  }, [])

  const cancelPending = useCallback(() => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer))
    timersRef.current = []
    if (requestRef.current) {
      requestRef.current.abort()
      requestRef.current = null
    }
  }, [])

  // Abort an in-flight analysis and release the preview URL on unmount.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      cancelPending()
      releasePreview()
    }
  }, [cancelPending, releasePreview])

  // Opened from a Dashboard card (/patient/screening?action=camera|upload):
  // start that action as soon as the page mounts.
  useEffect(() => {
    if (!autoAction || handledActionRef.current === autoAction) return
    handledActionRef.current = autoAction
    setError('')
    if (autoAction === 'camera') {
      setCameraOpen(true)
    } else if (autoAction === 'upload') {
      fileInputRef.current?.click()
    }
    onAutoActionHandled?.()
  }, [autoAction, onAutoActionHandled])

  const selectFile = useCallback(
    (file, source) => {
      const validation = validateImageFile(file)
      if (!validation.valid) {
        setError(validation.error)
        return null
      }

      cancelPending()
      releasePreview()
      let previewUrl = null
      if (!isPdfFile(file)) {
        previewUrl = URL.createObjectURL(file)
        previewUrlRef.current = previewUrl
      }

      const selection = { file, source, previewUrl }
      setSelected(selection)
      setAnalyseState('idle')
      setActiveStep(0)
      setError('')
      return selection
    },
    [cancelPending, releasePreview],
  )

  const startAnalysis = useCallback(
    async (selection) => {
      if (!selection || requestRef.current) return

      cancelPending()
      const controller = new AbortController()
      requestRef.current = controller
      setAnalyseState('analysing')
      setActiveStep(0)
      setError('')

      timersRef.current = STEP_DELAYS_MS.map((delay, index) =>
        window.setTimeout(() => {
          if (mountedRef.current && requestRef.current === controller) {
            setActiveStep(index + 1)
          }
        }, delay),
      )

      try {
        const screening = await screeningService.createScreening(selection.file, {
          source: selection.source,
          signal: controller.signal,
        })
        if (requestRef.current !== controller) return
        cancelPending()
        if (!mountedRef.current) return
        navigate(`/patient/screening/${screening.id}`, { state: { screening } })
      } catch (err) {
        if (err?.name === 'AbortError' || requestRef.current !== controller) return
        cancelPending()
        if (!mountedRef.current) return
        setAnalyseState('idle')
        setActiveStep(0)
        setError(err?.message || 'The screening could not be completed. Please try again.')
      }
    },
    [cancelPending, navigate],
  )

  function resetAll() {
    cancelPending()
    releasePreview()
    setSelected(null)
    setAnalyseState('idle')
    setActiveStep(0)
    setError('')
  }

  function openFilePicker() {
    fileInputRef.current?.click()
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) selectFile(file, 'upload')
  }

  function handleCameraCapture(file) {
    // Camera photo confirmed with "Use Photo": continue straight into the
    // screening pipeline without asking the patient to press another button.
    const selection = selectFile(file, 'camera')
    if (selection) startAnalysis(selection)
  }

  function handleAnalyse() {
    if (!selected || requestRef.current) return
    startAnalysis(selected)
  }

  const analysing = analyseState === 'analysing'

  return (
    <div className="screening-uploader">
      <div className="screen-actions">
        <button
          type="button"
          className="screen-action screen-action--camera"
          onClick={() => {
            setError('')
            setCameraOpen(true)
          }}
          disabled={analysing}
        >
          <span className="screen-action__icon" aria-hidden="true">
            <CameraIcon />
          </span>
          <span className="screen-action__body">
            <strong>{t('Open Camera')}</strong>
            <span>{t('Eye-focused capture with a live guide')}</span>
          </span>
          <span className="screen-action__arrow" aria-hidden="true">
            <ChevronRightIcon />
          </span>
        </button>

        <button
          type="button"
          className="screen-action"
          onClick={() => {
            setError('')
            openFilePicker()
          }}
          disabled={analysing}
        >
          <span className="screen-action__icon screen-action__icon--soft" aria-hidden="true">
            <UploadIcon />
          </span>
          <span className="screen-action__body">
            <strong>{t('Upload Image')}</strong>
            <span>{t('Choose a JPG, PNG or PDF file')}</span>
          </span>
          <span className="screen-action__arrow" aria-hidden="true">
            <ChevronRightIcon />
          </span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          className="sr-only"
          accept={UPLOAD_ACCEPT_ATTR}
          onChange={handleFileChange}
          aria-label={t('Upload an eye image (JPG, PNG or PDF)')}
          tabIndex={-1}
        />
      </div>

      {error ? (
        <div className="form-alert form-alert--error" role="alert">
          <AlertIcon />
          <span>{t(error)}</span>
        </div>
      ) : null}

      {selected ? (
        <section className="upload-panel panel-card" aria-label={t('Selected image')}>
          <div className="upload-panel__header">
            <h3>
              {analysing
                ? selected.source === 'camera'
                  ? t('Analysing your eye photo...')
                  : t('Analysing your image...')
                : selected.source === 'camera'
                  ? t('Eye photo ready')
                  : t('Ready for screening')}
            </h3>
            <span className="badge badge--blue">
              {selected.source === 'camera' ? t('Camera photo') : t('File upload')}
            </span>
          </div>

          <ImagePreview
            file={selected.file}
            previewUrl={selected.previewUrl}
            source={selected.source}
          />

          <ol className="analysis-steps" aria-label={t('Screening steps')}>
            {ANALYSIS_STEPS.map((step, index) => {
              const state = analysing
                ? index < activeStep
                  ? 'done'
                  : index === activeStep
                    ? 'active'
                    : 'pending'
                : 'idle'
              return (
                <li
                  key={step}
                  className={
                    state === 'active' ? 'is-active' : state === 'done' ? 'is-done' : undefined
                  }
                >
                  <span className="analysis-steps__num" aria-hidden="true">
                    {state === 'done' ? <CheckIcon /> : index + 1}
                  </span>
                  <span>{t(step)}</span>
                  {state === 'active' ? (
                    <span className="analysis-steps__spinner" aria-hidden="true" />
                  ) : null}
                </li>
              )
            })}
          </ol>

          <div className="upload-panel__actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={resetAll}
              disabled={analysing}
            >
              {t('Remove')}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleAnalyse}
              disabled={analysing}
              aria-busy={analysing}
            >
              {analysing ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>{t('Analysing...')}</span>
                </>
              ) : (
                <>
                  <EyeIcon />
                  <span>
                    {selected.source === 'camera' ? t('Analyse Photo') : t('Analyse Image')}
                  </span>
                </>
              )}
            </button>
          </div>

          <p className="upload-panel__privacy">
            <LockIcon />
            {t(
              'Your image is stored privately in your account. Screening results are a guide, not a medical diagnosis.',
            )}
          </p>
        </section>
      ) : (
        <div className="screening-empty">
          <p>
            {t('Choose')} <strong>{t('Open Camera')}</strong> {t('to capture just your eye, or')}{' '}
            <strong>{t('Upload Image')}</strong>{' '}
            {t('to use an existing close-up (JPG, PNG or PDF, up to 10 MB).')}
          </p>
          <Link to="/patient/reports" className="screening-empty__link">
            {t('View past reports')}
          </Link>
        </div>
      )}

      {cameraOpen ? (
        <Suspense fallback={null}>
          <CameraCapture
            open
            onClose={() => setCameraOpen(false)}
            onCapture={handleCameraCapture}
            onSwitchToUpload={openFilePicker}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
