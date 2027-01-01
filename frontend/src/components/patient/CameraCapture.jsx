import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertIcon,
  CameraIcon,
  CheckCircleIcon,
  CloseIcon,
  EyeIcon,
  FlashIcon,
  RefreshIcon,
  SwitchCameraIcon,
  UploadIcon,
} from '../common/icons'
import { useI18n } from '../../i18n/LanguageContext'

// ---------------------------------------------------------------------------
// Eye guide geometry (defined in a 400 x 300 SVG viewBox stretched over the
// camera stage; all layout maths below works in normalised stage fractions so
// it stays correct on every screen size).
// ---------------------------------------------------------------------------
const GUIDE = { cx: 200, cy: 140, rx: 98, ry: 46, viewW: 400, viewH: 300 }
const GUIDE_PATH = 'M 92 140 C 128 84 272 84 308 140 C 272 196 128 196 92 140 Z'

// MediaPipe Face Landmarker indices (478-point face mesh including iris rings).
const EYE_DEFS = [
  {
    key: 'right',
    contour: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
    upper: [160, 159, 158],
    lower: [144, 145, 153],
    corners: [33, 133],
    iris: [468, 469, 470, 471, 472],
    blink: 'eyeBlinkRight',
  },
  {
    key: 'left',
    contour: [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
    upper: [385, 386, 387],
    lower: [380, 381, 382],
    corners: [362, 263],
    iris: [473, 474, 475, 476, 477],
    blink: 'eyeBlinkLeft',
  },
]

// The eye must be at least this wide (relative to the video frame) before a
// photo is accepted, so the saved image is a close-up of the eye and not a
// tiny blurry patch of a distant face.
const MIN_EYE_WIDTH_RATIO = 0.085
// Eye-open verification: eye aspect ratio (EAR) and MediaPipe blink score.
const EAR_OPEN_THRESHOLD = 0.16
const BLINK_OPEN_THRESHOLD = 0.55
const DETECT_INTERVAL_MS = 90
const MAX_STORED_GUIDE = { status: 'loading', message: 'Loading eye detector...', eyes: [] }
// Mirrors the backend sharpness score (contrast-normalised Laplacian variance
// on a 256 px copy) so we can warn about a soft photo before submitting it.
const SHARPNESS_LONG_SIDE = 256
const SHARPNESS_CONTRAST_REF = 64
const SHARPNESS_CONTRAST_FLOOR = 8
const SHARPNESS_MIN_SCORE = 60

const BASE_URL = import.meta.env.BASE_URL || '/'
const WASM_PATH = `${BASE_URL}mediapipe/wasm`
const FACE_MODEL_PATH = `${BASE_URL}models/face_landmarker.task`

/** Phones and tablets have a back camera that gives sharper macro eye shots. */
function isMobileCameraDevice() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)
  const touchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return mobileUa || touchMac
}

/** True when the browser reports that this camera track can drive its LED torch. */
function torchSupported(capabilities) {
  const torch = capabilities?.torch
  return torch === true || (Array.isArray(torch) && torch.includes(true))
}

/** Best-effort check that the active track is a rear (environment) camera. */
function isRearCamera(track, settings, videoInputs, requestedDeviceId, fallbackFacing) {
  const facing = settings?.facingMode || track?.getSettings?.()?.facingMode
  if (facing) return facing === 'environment'
  const deviceId = settings?.deviceId || requestedDeviceId
  const device = videoInputs.find((item) => item.deviceId === deviceId)
  const label = device?.label || track?.label || ''
  if (label) {
    if (/front|user|facetime/i.test(label)) return false
    if (/back|rear|environment/i.test(label)) return true
  }
  return fallbackFacing === 'environment'
}

// The detector is shared between camera sessions and only loaded once.
let faceLandmarkerPromise = null

async function getFaceLandmarker() {
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = (async () => {
      const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision')
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH)
      const options = (delegate) => ({
        baseOptions: { modelAssetPath: FACE_MODEL_PATH, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
      })
      try {
        return await FaceLandmarker.createFromOptions(fileset, options('GPU'))
      } catch {
        return await FaceLandmarker.createFromOptions(fileset, options('CPU'))
      }
    })().catch((error) => {
      faceLandmarkerPromise = null
      throw error
    })
  }
  return faceLandmarkerPromise
}

function describeCameraError(error) {
  const name = error?.name || ''

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Camera permission was denied. Allow camera access in your browser settings and try again.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found on this device. Connect a camera or upload a JPG, PNG or PDF file instead.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your camera is already in use by another app. Close the other app and try again.'
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'Your camera could not start with the requested settings. Please try again.'
  }
  if (error?.message) return `Unable to open the camera: ${error.message}`
  return 'Unable to open the camera. Please check your device and try again.'
}

function mean(values) {
  return values.reduce((total, value) => total + value, 0) / values.length
}

function averagePoint(points) {
  return { x: mean(points.map((p) => p.x)), y: mean(points.map((p) => p.y)) }
}

/**
 * Measures one eye in video-pixel space: bounding box, iris centre, eye aspect
 * ratio (openness) and MediaPipe blink score.
 */
function measureEye(landmarks, def, blendshapes, videoWidth, videoHeight) {
  const point = (index) => {
    const landmark = landmarks[index]
    if (!landmark) return null
    return { x: landmark.x * videoWidth, y: landmark.y * videoHeight }
  }

  const corners = def.corners.map(point)
  if (corners.some((p) => !p)) return null

  const horizontal = Math.hypot(corners[0].x - corners[1].x, corners[0].y - corners[1].y)
  if (horizontal < 4) return null

  const upper = def.upper.map(point)
  const lower = def.lower.map(point)
  if (upper.some((p) => !p) || lower.some((p) => !p)) return null

  const vertical =
    upper.reduce((sum, top, index) => sum + Math.hypot(top.x - lower[index].x, top.y - lower[index].y), 0) /
    upper.length
  const ear = vertical / horizontal

  const contour = def.contour.map(point).filter(Boolean)
  if (contour.length < 4) return null
  const xs = contour.map((p) => p.x)
  const ys = contour.map((p) => p.y)
  const bbox = { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) }

  const irisPoints = def.iris.map(point).filter(Boolean)
  const iris = irisPoints.length
    ? averagePoint(irisPoints)
    : { x: (bbox.x1 + bbox.x2) / 2, y: (bbox.y1 + bbox.y2) / 2 }

  const blinkCategory = blendshapes?.find((item) => item.categoryName === def.blink)
  const blink = typeof blinkCategory?.score === 'number' ? blinkCategory.score : null
  const open = ear >= EAR_OPEN_THRESHOLD && (blink === null || blink < BLINK_OPEN_THRESHOLD)

  return {
    ear,
    blink,
    open,
    bbox,
    iris,
    width: bbox.x2 - bbox.x1,
    height: bbox.y2 - bbox.y1,
  }
}

/** Maps a point from video pixels to stage pixels (video uses object-fit: cover). */
function videoPointToStage(x, y, videoWidth, videoHeight, stageWidth, stageHeight) {
  const scale = Math.max(stageWidth / videoWidth, stageHeight / videoHeight)
  return {
    x: x * scale + (stageWidth - videoWidth * scale) / 2,
    y: y * scale + (stageHeight - videoHeight * scale) / 2,
    scale,
  }
}

/** Inverse of videoPointToStage for the guide's centre region. */
function guideCropInVideoSpace(videoWidth, videoHeight, stageWidth, stageHeight) {
  const scale = Math.max(stageWidth / videoWidth, stageHeight / videoHeight)
  const offsetX = (stageWidth - videoWidth * scale) / 2
  const offsetY = (stageHeight - videoHeight * scale) / 2
  const cxStage = (GUIDE.cx / GUIDE.viewW) * stageWidth
  const cyStage = (GUIDE.cy / GUIDE.viewH) * stageHeight
  const halfWidth = ((GUIDE.rx * 1.35) / GUIDE.viewW) * stageWidth / scale
  const halfHeight = ((GUIDE.ry * 1.7) / GUIDE.viewH) * stageHeight / scale
  const cx = (cxStage - offsetX) / scale
  const cy = (cyStage - offsetY) / scale

  return clampCrop(cx - halfWidth, cy - halfHeight, cx + halfWidth, cy + halfHeight, videoWidth, videoHeight)
}

function clampCrop(x1, y1, x2, y2, videoWidth, videoHeight) {
  let left = x1
  let top = y1
  let right = x2
  let bottom = y2

  // Shift (rather than shrink) the window so it keeps its size inside the frame.
  if (left < 0) {
    right -= left
    left = 0
  } else if (right > videoWidth) {
    left -= right - videoWidth
    right = videoWidth
  }
  if (top < 0) {
    bottom -= top
    top = 0
  } else if (bottom > videoHeight) {
    top -= bottom - videoHeight
    bottom = videoHeight
  }

  left = Math.max(0, left)
  top = Math.max(0, top)
  right = Math.min(videoWidth, right)
  bottom = Math.min(videoHeight, bottom)

  return {
    x: Math.round(left),
    y: Math.round(top),
    w: Math.max(1, Math.round(right - left)),
    h: Math.max(1, Math.round(bottom - top)),
  }
}

/** Square-ish crop around the detected eye: eye + eyelids only, no full face. */
function eyeCropFromBox(bbox, videoWidth, videoHeight) {
  const width = bbox.x2 - bbox.x1
  const height = bbox.y2 - bbox.y1
  const cx = (bbox.x1 + bbox.x2) / 2
  const cy = (bbox.y1 + bbox.y2) / 2
  const halfWidth = width * 1.12
  const halfHeight = Math.max(width * 0.82, height * 1.15)

  return clampCrop(cx - halfWidth, cy - halfHeight, cx + halfWidth, cy + halfHeight, videoWidth, videoHeight)
}

/**
 * Same sharpness formula as the backend: contrast-normalised variance of the
 * Laplacian on a 256 px grayscale copy of the captured eye crop.
 */
function measureCanvasSharpness(sourceCanvas) {
  const width = sourceCanvas.width
  const height = sourceCanvas.height
  if (!width || !height) return null
  const scale = Math.min(1, SHARPNESS_LONG_SIDE / Math.max(width, height))
  const w = Math.max(8, Math.round(width * scale))
  const h = Math.max(8, Math.round(height * scale))
  const scratch = document.createElement('canvas')
  scratch.width = w
  scratch.height = h
  const context = scratch.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(sourceCanvas, 0, 0, width, height, 0, 0, w, h)
  const pixels = context.getImageData(0, 0, w, h).data
  const gray = new Float32Array(w * h)
  let sum = 0
  for (let i = 0; i < gray.length; i += 1) {
    const offset = i * 4
    const value = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2]
    gray[i] = value
    sum += value
  }
  const mean = sum / gray.length
  let variance = 0
  for (let i = 0; i < gray.length; i += 1) {
    const diff = gray[i] - mean
    variance += diff * diff
  }
  variance /= gray.length
  let laplacian = 0
  let count = 0
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const index = y * w + x
      const value = gray[index - w] + gray[index + w] + gray[index - 1] + gray[index + 1] - 4 * gray[index]
      laplacian += value * value
      count += 1
    }
  }
  if (!count) return null
  const contrast = Math.max(Math.sqrt(variance), SHARPNESS_CONTRAST_FLOOR)
  return (laplacian / count) * (SHARPNESS_CONTRAST_REF / contrast) ** 2
}

/**
 * Full-screen modal that opens the device camera, locks onto the human eye
 * with MediaPipe Face Landmarker and only captures the eye region once an open
 * eye is positioned inside the on-screen eye guide.
 */
export default function CameraCapture({ open, onClose, onCapture, onSwitchToUpload }) {
  const { t } = useI18n()
  const videoRef = useRef(null)
  const stageRef = useRef(null)
  const streamRef = useRef(null)
  const captureUrlRef = useRef(null)
  const landmarkerRef = useRef(null)
  const targetBoxRef = useRef(null)

  const [status, setStatus] = useState('starting') // 'starting' | 'live' | 'captured' | 'error'
  const [error, setError] = useState('')
  const [captured, setCaptured] = useState(null) // { file, url }
  const [captureBlurry, setCaptureBlurry] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [detectorState, setDetectorState] = useState('loading') // 'loading' | 'ready' | 'unavailable'
  const [guide, setGuide] = useState(MAX_STORED_GUIDE)
  // Mobile opens on the back camera; desktops open on the front webcam.
  const [facingMode, setFacingMode] = useState(() =>
    isMobileCameraDevice() ? 'environment' : 'user',
  )
  const [videoDevices, setVideoDevices] = useState([])
  const [activeDeviceId, setActiveDeviceId] = useState('')
  const [requestedDeviceId, setRequestedDeviceId] = useState('')
  const isMobile = isMobileCameraDevice()

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  const revokeCapture = useCallback(() => {
    if (captureUrlRef.current) {
      URL.revokeObjectURL(captureUrlRef.current)
      captureUrlRef.current = null
    }
  }, [])

  // Load the eye detector (MediaPipe Face Landmarker, bundled locally).
  useEffect(() => {
    if (!open) return undefined
    let cancelled = false

    setDetectorState('loading')
    setGuide(MAX_STORED_GUIDE)
    targetBoxRef.current = null

    getFaceLandmarker()
      .then((landmarker) => {
        if (cancelled) return
        landmarkerRef.current = landmarker
        setDetectorState('ready')
      })
      .catch((detectorError) => {
        if (cancelled) return
        console.warn('Eye detector unavailable:', detectorError)
        landmarkerRef.current = null
        setDetectorState('unavailable')
      })

    return () => {
      cancelled = true
    }
  }, [open, attempt])

  // Start (and cleanly stop) the camera whenever the modal opens or retries.
  useEffect(() => {
    if (!open) return undefined
    let cancelled = false

    setCaptured(null)
    setCaptureBlurry(false)
    setTorchOn(false)
    setError('')
    setStatus('starting')
    targetBoxRef.current = null
    revokeCapture()
    stopStream()

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          'Camera access is not available in this browser or connection. Use a modern browser on HTTPS or localhost, or upload an image instead.',
        )
        setStatus('error')
        return
      }

      try {
        let stream
        let lastError
        const videoBase = { width: { ideal: 1920 }, height: { ideal: 1080 } }
        const videoOptions = []
        if (requestedDeviceId) {
          videoOptions.push({ ...videoBase, deviceId: { exact: requestedDeviceId } })
        }
        videoOptions.push({ ...videoBase, facingMode: { ideal: facingMode } })
        videoOptions.push(true)

        for (const video of videoOptions) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: false, video })
            break
          } catch (err) {
            lastError = err
            // A denied permission will not succeed on retry — surface it now.
            if (
              err?.name === 'NotAllowedError' ||
              err?.name === 'PermissionDeniedError' ||
              err?.name === 'SecurityError'
            ) {
              throw err
            }
          }
        }
        if (!stream) throw lastError

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        streamRef.current = stream

        const activeTrack = stream.getVideoTracks()[0]
        const activeSettings = activeTrack?.getSettings?.() || {}

        // Enumerate video inputs once permission is granted so labels are
        // available (needed to know the lens direction for the torch).
        let videoInputs = []
        try {
          const devices = await navigator.mediaDevices.enumerateDevices()
          videoInputs = devices.filter((device) => device.kind === 'videoinput')
        } catch {
          // Device enumeration is optional — the facing-mode toggle still works.
        }
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        setActiveDeviceId(activeSettings.deviceId || requestedDeviceId || '')
        setVideoDevices(videoInputs)

        // Ask the camera for continuous autofocus/exposure where supported, and
        // on phones automatically switch on the rear-camera torch so dim rooms
        // still give well-lit, sharper eye photos.
        let torchEnabled = false
        try {
          const capabilities = activeTrack?.getCapabilities?.() || {}
          const advanced = []
          if (Array.isArray(capabilities.focusMode) && capabilities.focusMode.includes('continuous')) {
            advanced.push({ focusMode: 'continuous' })
          }
          if (
            Array.isArray(capabilities.exposureMode) &&
            capabilities.exposureMode.includes('continuous')
          ) {
            advanced.push({ exposureMode: 'continuous' })
          }
          const rear = isRearCamera(
            activeTrack,
            activeSettings,
            videoInputs,
            requestedDeviceId,
            facingMode,
          )
          const wantsTorch = isMobile && rear && torchSupported(capabilities)
          if (wantsTorch) advanced.push({ torch: true })
          if (advanced.length) {
            try {
              await activeTrack.applyConstraints({ advanced })
              torchEnabled = wantsTorch
            } catch {
              // Some devices advertise a mode they reject; retry with torch only.
              if (wantsTorch) {
                try {
                  await activeTrack.applyConstraints({ advanced: [{ torch: true }] })
                  torchEnabled = true
                } catch {
                  torchEnabled = false
                }
              }
            }
          }
        } catch {
          // Optional camera tuning — not every browser/device supports it.
        }
        if (!cancelled) setTorchOn(torchEnabled)

        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          try {
            await video.play()
          } catch {
            // Autoplay can be interrupted while the element mounts; the stream still displays.
          }
        }
        if (!cancelled) setStatus('live')
      } catch (err) {
        if (cancelled) return
        setError(describeCameraError(err))
        setStatus('error')
      }
    }

    startCamera()

    return () => {
      cancelled = true
      stopStream()
      revokeCapture()
    }
  }, [open, attempt, facingMode, requestedDeviceId, stopStream, revokeCapture])

  const evaluateFrame = useCallback((result, video, stage) => {
    const videoWidth = video.videoWidth
    const videoHeight = video.videoHeight
    const stageWidth = stage.clientWidth
    const stageHeight = stage.clientHeight
    if (!videoWidth || !videoHeight || !stageWidth || !stageHeight) return

    const landmarks = result?.faceLandmarks?.[0]
    const blendshapes = result?.faceBlendshapes?.[0]?.categories
    const guideCentre = {
      x: (GUIDE.cx / GUIDE.viewW) * stageWidth,
      y: (GUIDE.cy / GUIDE.viewH) * stageHeight,
      rx: (GUIDE.rx / GUIDE.viewW) * stageWidth,
      ry: (GUIDE.ry / GUIDE.viewH) * stageHeight,
    }

    const eyes = []
    if (landmarks) {
      for (const def of EYE_DEFS) {
        const eye = measureEye(landmarks, def, blendshapes, videoWidth, videoHeight)
        if (!eye) continue

        const irisStage = videoPointToStage(
          eye.iris.x,
          eye.iris.y,
          videoWidth,
          videoHeight,
          stageWidth,
          stageHeight,
        )
        const topLeft = videoPointToStage(
          eye.bbox.x1,
          eye.bbox.y1,
          videoWidth,
          videoHeight,
          stageWidth,
          stageHeight,
        )
        const bottomRight = videoPointToStage(
          eye.bbox.x2,
          eye.bbox.y2,
          videoWidth,
          videoHeight,
          stageWidth,
          stageHeight,
        )

        eyes.push({
          key: def.key,
          open: eye.open,
          width: eye.width,
          bbox: eye.bbox,
          iris: eye.iris,
          stageIris: irisStage,
          svg: {
            x: (topLeft.x / stageWidth) * GUIDE.viewW,
            y: (topLeft.y / stageHeight) * GUIDE.viewH,
            w: ((bottomRight.x - topLeft.x) / stageWidth) * GUIDE.viewW,
            h: ((bottomRight.y - topLeft.y) / stageHeight) * GUIDE.viewH,
          },
        })
      }
    }

    // Only an open eye can be the capture target; prefer the one closest to the guide.
    let target = null
    for (const eye of eyes) {
      if (!eye.open) continue
      const dx = (eye.stageIris.x - guideCentre.x) / (guideCentre.rx * 0.9)
      const dy = (eye.stageIris.y - guideCentre.y) / (guideCentre.ry * 0.9)
      eye.distance = dx * dx + dy * dy
      eye.inside = eye.distance <= 1
      eye.bigEnough = eye.width / videoWidth >= MIN_EYE_WIDTH_RATIO
      if (!target || eye.distance < target.distance) target = eye
    }

    let nextStatus = 'searching'
    let message = 'Place your eye inside the guide'

    if (eyes.length === 0) {
      nextStatus = 'searching'
      message = 'Place your eye inside the guide'
    } else if (!target) {
      nextStatus = 'closed'
      message = 'Open your eye to continue'
    } else if (!target.inside) {
      nextStatus = 'align'
      message = 'Move your eye into the guide'
    } else if (!target.bigEnough) {
      nextStatus = 'too-far'
      message = 'Move closer — your eye should fill the guide'
    } else {
      nextStatus = 'ready'
      message = 'Eye detected — hold steady'
    }

    targetBoxRef.current = target ? target.bbox : null

    setGuide({
      status: nextStatus,
      message,
      eyes: eyes.map((eye) => ({
        key: eye.key,
        open: eye.open,
        isTarget: eye === target,
        svg: eye.svg,
      })),
    })
  }, [])

  // Run eye detection on the live video while the camera is live and the
  // detector has loaded.
  useEffect(() => {
    if (!open || status !== 'live' || detectorState !== 'ready') return undefined
    let cancelled = false
    let timer = null
    let lastDetect = 0
    let lastTimestamp = 0

    const tick = () => {
      if (cancelled) return
      const video = videoRef.current
      const stage = stageRef.current
      const landmarker = landmarkerRef.current
      const now = performance.now()

      if (video && stage && landmarker && video.readyState >= 2 && video.videoWidth > 0) {
        if (now - lastDetect >= DETECT_INTERVAL_MS) {
          lastDetect = now
          lastTimestamp = Math.max(lastTimestamp + 1, Math.round(now))
          try {
            const result = landmarker.detectForVideo(video, lastTimestamp)
            evaluateFrame(result, video, stage)
          } catch {
            // A single bad frame should never break the camera loop.
          }
        }
      }
      timer = window.setTimeout(tick, 60)
    }

    tick()

    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [open, status, detectorState, evaluateFrame])

  // Lock background scroll while the modal is open.
  useEffect(() => {
    if (!open) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  // Close on Escape.
  useEffect(() => {
    if (!open) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const effectiveGuide =
    detectorState === 'loading'
      ? { status: 'loading', message: 'Loading eye detector...', eyes: [] }
      : detectorState === 'unavailable'
        ? {
            status: 'unavailable',
            message: 'Eye detector unavailable — centre your eye in the guide',
            eyes: [],
          }
        : guide

  const canCapture =
    status === 'live' && (effectiveGuide.status === 'ready' || effectiveGuide.status === 'unavailable')

  function handleCapture() {
    const video = videoRef.current
    const stage = stageRef.current
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError('The camera is not ready yet. Please wait a moment and try again.')
      return
    }
    if (!canCapture) {
      setError(
        effectiveGuide.status === 'closed'
          ? 'Your eye appears to be closed. Open it and hold still, then capture.'
          : 'No open eye is inside the guide yet. Position your eye inside the outline first.',
      )
      return
    }

    const videoWidth = video.videoWidth
    const videoHeight = video.videoHeight
    let crop = null

    if (targetBoxRef.current) {
      crop = eyeCropFromBox(targetBoxRef.current, videoWidth, videoHeight)
    } else if (stage) {
      crop = guideCropInVideoSpace(videoWidth, videoHeight, stage.clientWidth, stage.clientHeight)
    }

    if (!crop) {
      setError('Could not frame your eye. Please try again.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = crop.w
    canvas.height = crop.h
    const context = canvas.getContext('2d')
    if (!context) {
      setError('Your browser could not capture the photo. Please try again.')
      return
    }
    // Draw only the eye region — the rest of the face is left out of the photo.
    context.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
    const sharpness = measureCanvasSharpness(canvas)
    const blurry = sharpness !== null && sharpness < SHARPNESS_MIN_SCORE

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Could not capture the photo. Please try again.')
          return
        }
        stopStream()
        revokeCapture()
        const url = URL.createObjectURL(blob)
        captureUrlRef.current = url
        const stamp = new Date()
          .toISOString()
          .replace(/[-:T]/g, '')
          .slice(0, 14)
        const file = new File([blob], `eye-photo-${stamp}.jpg`, { type: 'image/jpeg' })
        targetBoxRef.current = null
        setCaptured({ file, url })
        setCaptureBlurry(blurry)
        setStatus('captured')
        setError('')
      },
      'image/jpeg',
      0.92,
    )
  }

  function handleRetake() {
    revokeCapture()
    setCaptured(null)
    setCaptureBlurry(false)
    setError('')
    setAttempt((value) => value + 1)
  }

  function handleUsePhoto() {
    if (!captured) return
    onCapture?.(captured.file)
    onClose?.()
  }

  function handleSwitchToUpload() {
    onClose?.()
    onSwitchToUpload?.()
  }

  function handleSwitchCamera() {
    if (status !== 'live') return
    setError('')
    if (videoDevices.length > 1) {
      const currentId = activeDeviceId || requestedDeviceId
      const currentIndex = videoDevices.findIndex((device) => device.deviceId === currentId)
      const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % videoDevices.length : 0
      const next = videoDevices[nextIndex]
      if (next?.deviceId && next.deviceId !== currentId) {
        setRequestedDeviceId(next.deviceId)
        return
      }
    }
    // Fall back to flipping facingMode when devices cannot be enumerated.
    setRequestedDeviceId('')
    setFacingMode((mode) => (mode === 'environment' ? 'user' : 'environment'))
  }

  const showSwitchCamera = status === 'live' && (videoDevices.length > 1 || isMobile)

  // Render through a portal on <body> so page animations/transforms on
  // ancestors cannot trap this fixed-position overlay inside the page card.
  return createPortal(
    <div
      className="camera-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('Eye camera capture')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div className="camera-dialog">
        <header className="camera-dialog__header">
          <div className="camera-dialog__title">
            <span className="camera-dialog__title-icon" aria-hidden="true">
              <CameraIcon />
            </span>
            <div>
              <strong>{t('Eye Camera')}</strong>
              <span>{t('Focus on one eye — only the eye area is captured')}</span>
            </div>
          </div>
          <button
            type="button"
            className="camera-dialog__close"
            onClick={onClose}
            aria-label={t('Close camera')}
          >
            <CloseIcon />
          </button>
        </header>

        <div className="camera-stage" ref={stageRef}>
          {status === 'starting' || status === 'live' ? (
            <>
              <video
                ref={videoRef}
                className={`camera-stage__video${status === 'live' ? ' is-live' : ''}`}
                autoPlay
                playsInline
                muted
              />
              {status === 'starting' ? (
                <div className="camera-stage__overlay" role="status">
                  <span className="camera-stage__spinner" aria-hidden="true" />
                  <p>{t('Starting camera...')}</p>
                </div>
              ) : (
                <>
                  <span className="camera-stage__badge">
                    <i aria-hidden="true" />
                    {t('Camera live')}
                  </span>

                  {torchOn ? (
                    <span className="camera-stage__badge camera-stage__badge--flash" role="status">
                      <FlashIcon />
                      {t('Flash on')}
                    </span>
                  ) : null}

                  {showSwitchCamera ? (
                    <button
                      type="button"
                      className="camera-switch"
                      onClick={handleSwitchCamera}
                      aria-label={t('Switch camera')}
                      title={t('Switch camera')}
                    >
                      <SwitchCameraIcon />
                      <span>{t('Switch camera')}</span>
                    </button>
                  ) : null}

                  <svg
                    className={`camera-guide camera-guide--${effectiveGuide.status}`}
                    viewBox={`0 0 ${GUIDE.viewW} ${GUIDE.viewH}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <mask id="camera-guide-mask">
                        <rect width={GUIDE.viewW} height={GUIDE.viewH} fill="#ffffff" />
                        <path d={GUIDE_PATH} fill="#000000" />
                      </mask>
                    </defs>
                    <rect
                      width={GUIDE.viewW}
                      height={GUIDE.viewH}
                      fill="rgba(4, 14, 30, 0.56)"
                      mask="url(#camera-guide-mask)"
                    />
                    <path className="camera-guide__lens" d={GUIDE_PATH} />
                    {effectiveGuide.eyes.map((eye) => (
                      <g
                        key={eye.key}
                        className={`camera-eye${eye.isTarget ? ' is-target' : ''}${
                          eye.open ? ' is-open' : ' is-closed'
                        }`}
                      >
                        <rect
                          x={eye.svg.x - 4}
                          y={eye.svg.y - 4}
                          width={Math.max(8, eye.svg.w + 8)}
                          height={Math.max(8, eye.svg.h + 8)}
                          rx="12"
                        />
                        <circle
                          cx={eye.svg.x + eye.svg.w / 2}
                          cy={eye.svg.y + eye.svg.h / 2}
                          r="3.2"
                        />
                      </g>
                    ))}
                  </svg>

                  <span
                    className={`camera-guide-status camera-guide-status--${effectiveGuide.status}`}
                    role="status"
                    aria-live="polite"
                  >
                    {effectiveGuide.status === 'ready' ? (
                      <CheckCircleIcon />
                    ) : effectiveGuide.status === 'closed' ? (
                      <AlertIcon />
                    ) : (
                      <EyeIcon />
                    )}
                    {t(effectiveGuide.message)}
                  </span>
                </>
              )}
            </>
          ) : null}

          {status === 'captured' && captured ? (
            <>
              <img
                className="camera-stage__shot"
                src={captured.url}
                alt={t('Captured eye photo preview')}
              />
              <span className="camera-stage__badge camera-stage__badge--ok">
                {t('Eye photo captured')}
              </span>
            </>
          ) : null}

          {status === 'error' ? (
            <div className="camera-stage__error" role="alert">
              <span className="camera-stage__error-icon" aria-hidden="true">
                <AlertIcon />
              </span>
              <h3>{t('Camera unavailable')}</h3>
              <p>{t(error)}</p>
              <div className="camera-stage__error-actions">
                <button
                  type="button"
                  className="btn btn--light"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  <RefreshIcon />
                  {t('Try Again')}
                </button>
                {onSwitchToUpload ? (
                  <button type="button" className="btn btn--ghost-light" onClick={handleSwitchToUpload}>
                    <UploadIcon />
                    {t('Upload Image Instead')}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <footer className="camera-dialog__footer">
          {status === 'captured' ? (
            <>
              {captureBlurry ? (
                <p className="camera-dialog__warning" role="status">
                  <AlertIcon />
                  <span>
                    {t(
                      'Photo looks a bit blurry. Hold steady or move the phone slightly back, then retake for a better result.',
                    )}
                  </span>
                </p>
              ) : null}
              <p className="camera-dialog__hint">
                {t(
                  'Only your eye area is included in this photo. Happy with it? Use it to start the quality check and AI analysis.',
                )}
              </p>
              <div className="camera-dialog__actions">
                <button type="button" className="btn btn--ghost" onClick={handleRetake}>
                  <RefreshIcon />
                  {t('Retake')}
                </button>
                <button type="button" className="btn btn--primary" onClick={handleUsePhoto}>
                  <CameraIcon />
                  {t('Use Photo & Analyse')}
                </button>
              </div>
            </>
          ) : status === 'error' ? (
            <>
              <p className="camera-dialog__hint">
                {t('Your photo is only captured when you press the button.')}
              </p>
              <div className="camera-dialog__actions">
                <button type="button" className="btn btn--ghost" onClick={onClose}>
                  {t('Close')}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="camera-dialog__hint">
                {t(
                  'Align one eye inside the guide. Capture unlocks when an open eye is detected.',
                )}
              </p>
              <div className="camera-dialog__actions">
                <button type="button" className="btn btn--ghost" onClick={onClose}>
                  {t('Cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleCapture}
                  disabled={!canCapture}
                >
                  <CameraIcon />
                  {t('Capture Eye Photo')}
                </button>
              </div>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  )
}
