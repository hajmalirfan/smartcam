/**
 * Lightweight voice-to-text helper built on the browser's native Speech
 * Recognition API (`SpeechRecognition` / `webkitSpeechRecognition`).
 *
 * No model is bundled or downloaded: Chromium-based browsers (Chrome, Edge)
 * provide the speech model themselves, and recognition follows the active UI
 * language (`en-IN` for English, `ta-IN` for Tamil).
 */

export function getSpeechRecognitionConstructor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

export function isSpeechRecognitionSupported() {
  return Boolean(getSpeechRecognitionConstructor())
}

/**
 * Create and start a dictation session.
 *
 * @param {{
 *   lang: string,
 *   onTranscript?: (transcript: string, isFinal: boolean) => void,
 *   onStart?: () => void,
 *   onEnd?: () => void,
 *   onError?: (code: string) => void,
 * }} options
 * @returns {object|null} recognition controller with `stop()` / `abort()`
 */
export function startSpeechRecognition({ lang, onTranscript, onStart, onEnd, onError }) {
  const Recognition = getSpeechRecognitionConstructor()
  if (!Recognition) return null

  const recognition = new Recognition()
  recognition.lang = lang || 'en-IN'
  recognition.continuous = true
  recognition.interimResults = true
  recognition.maxAlternatives = 1

  let stopped = false
  let ended = false

  const finish = () => {
    if (ended) return
    ended = true
    onEnd?.()
  }

  recognition.onstart = () => {
    onStart?.()
  }

  recognition.onresult = (event) => {
    let transcript = ''
    let isFinal = true
    for (let index = 0; index < event.results.length; index += 1) {
      const result = event.results[index]
      transcript += result[0]?.transcript || ''
      if (!result.isFinal) isFinal = false
    }
    onTranscript?.(transcript.trim(), isFinal)
  }

  recognition.onerror = (event) => {
    // "aborted" happens on normal cleanup and should stay silent.
    if (event.error !== 'aborted') onError?.(event.error || 'unknown')
  }

  recognition.onend = () => {
    finish()
  }

  try {
    recognition.start()
  } catch {
    // Calling start twice or starting while unavailable throws InvalidStateError.
    onError?.('start-failed')
    finish()
    return null
  }

  return {
    stop() {
      if (stopped) return
      stopped = true
      try {
        recognition.stop()
      } catch {
        finish()
      }
    },
    abort() {
      if (stopped) return
      stopped = true
      try {
        recognition.abort()
      } catch {
        finish()
      }
    },
  }
}

/** User-friendly keys for SpeechRecognition error codes. */
export const VOICE_ERROR_KEYS = {
  'not-allowed': 'Microphone access was denied. Allow microphone access in your browser settings and try again.',
  'service-not-allowed':
    'Voice input is blocked by this browser. Allow microphone access or use Chrome or Edge.',
  'audio-capture': 'No microphone was found. Connect a microphone and try again.',
  'no-speech': 'No speech was detected. Tap the microphone and try speaking again.',
  network: 'Voice input needs an internet connection. Check your connection and try again.',
  'language-not-supported':
    'Voice input is not available for the selected language in this browser.',
  'start-failed': 'Voice input could not start. Please try again.',
}

/** Message shown when the browser has no Speech Recognition API at all. */
export const VOICE_UNSUPPORTED_KEY =
  'Voice input is not supported in this browser. Use Google Chrome or Microsoft Edge.'
