import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
import { CloseIcon, MicIcon, SendIcon, TrashIcon } from './icons'
import { LogoMark } from './Brand'
import { getAssistantReply, getSuggestedPrompts } from '../../services/aiAssistant'
import {
  VOICE_ERROR_KEYS,
  VOICE_UNSUPPORTED_KEY,
  isSpeechRecognitionSupported,
  startSpeechRecognition,
} from '../../services/voiceToText'

const MAX_STORED_MESSAGES = 60
const MAX_INPUT_LENGTH = 2000

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function formatTime(timestamp, locale) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
}

function welcomeMessage(firstName, isAdmin, t) {
  const name = firstName ? ` ${firstName}` : ''
  const content = isAdmin
    ? `${t("Hi{name}! I'm SmartEye AI, your admin console assistant.", { name })}\n\n${t(
        'Ask me how to use the dashboard, manage user accounts, or anything about eye screening.',
      )}`
    : `${t("Hi{name}! I'm SmartEye AI, your eye-health assistant.", { name })}\n\n${t(
        'Ask me anything about eye screening, understanding your report or keeping your eyes healthy.',
      )}`
  return {
    id: createId(),
    role: 'assistant',
    content,
    createdAt: Date.now(),
  }
}

function loadInteractionId(storageKey) {
  try {
    return window.localStorage.getItem(storageKey) || null
  } catch {
    return null
  }
}

function loadMessages(storageKey) {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed.every((item) => item && typeof item.content === 'string' && item.role)
      ) {
        return parsed
      }
    }
  } catch {
    // Ignore corrupted storage and start a fresh conversation.
  }
  return null
}

/**
 * ChatGPT-style conversation surface, rendered either as a floating panel
 * (`variant="panel"`) or as the full-height card on the AI Assistant page.
 * `audience="admin"` switches the greeting, suggestions and knowledge base to
 * the administrator console; the default keeps the patient experience.
 *
 * Voice input uses the browser's built-in Speech Recognition API (Chrome /
 * Edge) — no model is bundled, and recognition follows the active UI language.
 */
export default function AIChat({ variant = 'panel', audience = 'patient', onClose }) {
  const { user } = useAuth()
  const { language, locale, speechLanguage, t } = useI18n()
  const firstName = (user?.fullName || '').trim().split(/\s+/)[0] || ''
  const isAdmin = audience === 'admin'
  const role = isAdmin ? 'admin' : 'patient'

  const storageKey = useMemo(
    () => `smarteye.assistant.v1.${isAdmin ? 'admin.' : ''}${user?.email || 'guest'}`,
    [isAdmin, user?.email],
  )
  const interactionStorageKey = useMemo(() => `${storageKey}.interaction`, [storageKey])
  const prompts = useMemo(() => getSuggestedPrompts(role, language), [role, language])

  const [messages, setMessages] = useState(
    () => loadMessages(storageKey) || [welcomeMessage(firstName, isAdmin, t)],
  )
  const [interactionId, setInteractionId] = useState(() => loadInteractionId(interactionStorageKey))
  const [draft, setDraft] = useState('')
  const [thinking, setThinking] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState('')

  const listRef = useRef(null)
  const inputRef = useRef(null)
  const mountedRef = useRef(true)
  const recognitionRef = useRef(null)
  const baseDraftRef = useRef('')
  const draftRef = useRef('')

  // Keep a ref copy of the draft for speech callbacks and end-of-session focus.
  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  // Reload the conversation if the signed-in account or audience changes.
  useEffect(() => {
    setMessages(loadMessages(storageKey) || [welcomeMessage(firstName, isAdmin, t)])
    setInteractionId(loadInteractionId(interactionStorageKey))
    setDraft('')
    setThinking(false)
    // `t` intentionally omitted: only reload on account/audience change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, interactionStorageKey, firstName, isAdmin])

  // Keep an untouched welcome message in the currently selected language.
  useEffect(() => {
    setMessages((previous) => {
      if (previous.length === 1 && previous[0]?.role === 'assistant') {
        return [welcomeMessage(firstName, isAdmin, t)]
      }
      return previous
    })
    // Only re-render the greeting when the language changes, not on every t change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Persist the conversation so it survives navigation and page reloads.
  useEffect(() => {
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)),
      )
    } catch {
      // Storage can be unavailable (private mode / quota). Chat still works in memory.
    }
  }, [messages, storageKey])

  // Remember the Gemini interaction id so follow-up questions keep context.
  useEffect(() => {
    try {
      if (interactionId) {
        window.localStorage.setItem(interactionStorageKey, interactionId)
      } else {
        window.localStorage.removeItem(interactionStorageKey)
      }
    } catch {
      // Storage can be unavailable (private mode / quota). Chat still works in memory.
    }
  }, [interactionId, interactionStorageKey])

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }, [messages, thinking])

  // Grow the textarea with its content, up to the CSS max-height.
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`
  }, [draft])

  useEffect(() => {
    if (variant === 'panel') {
      inputRef.current?.focus({ preventScroll: true })
    }
  }, [variant])

  // Escape closes the floating panel.
  useEffect(() => {
    if (variant !== 'panel' || !onClose) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [variant, onClose])

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    if (recognition) {
      try {
        recognition.stop()
      } catch {
        // Already stopped.
      }
    }
    setListening(false)
  }, [])

  // Stop dictation and release the microphone when the chat unmounts.
  useEffect(
    () => () => {
      const recognition = recognitionRef.current
      recognitionRef.current = null
      if (recognition) {
        try {
          recognition.abort()
        } catch {
          // Already stopped.
        }
      }
    },
    [],
  )

  // Changing the interface language ends the current dictation session so the
  // next attempt listens in the newly selected language.
  useEffect(() => {
    stopListening()
    setVoiceError('')
  }, [speechLanguage, stopListening])

  const toggleListening = useCallback(() => {
    if (listening) {
      stopListening()
      return
    }

    setVoiceError('')

    if (!isSpeechRecognitionSupported()) {
      setVoiceError(t(VOICE_UNSUPPORTED_KEY))
      return
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setVoiceError(t('Voice input requires a secure connection (HTTPS or localhost).'))
      return
    }

    baseDraftRef.current = draftRef.current
    const baseDraft = baseDraftRef.current

    const controller = startSpeechRecognition({
      lang: speechLanguage,
      onStart: () => {
        if (!mountedRef.current) return
        setListening(true)
      },
      onTranscript: (transcript) => {
        if (!mountedRef.current) return
        const prefix = baseDraft.trim() ? `${baseDraft.trimEnd()} ` : ''
        const next = `${prefix}${transcript}`.slice(0, MAX_INPUT_LENGTH)
        draftRef.current = next
        setDraft(next)
      },
      onError: (code) => {
        if (!mountedRef.current) return
        if (code === 'no-speech') {
          setVoiceError(t(VOICE_ERROR_KEYS[code]))
          return
        }
        setVoiceError(t(VOICE_ERROR_KEYS[code] || 'Voice input could not start. Please try again.'))
      },
      onEnd: () => {
        recognitionRef.current = null
        if (!mountedRef.current) return
        setListening(false)
        window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
      },
    })

    if (!controller) {
      if (isSpeechRecognitionSupported()) {
        setVoiceError(t('Voice input could not start. Please try again.'))
      } else {
        setVoiceError(t(VOICE_UNSUPPORTED_KEY))
      }
      return
    }

    recognitionRef.current = controller
    setListening(true)
  }, [listening, speechLanguage, stopListening, t])

  const sendMessage = useCallback(
    async (rawText) => {
      const text = String(rawText || '').trim()
      if (!text || thinking) return

      if (listening) stopListening()

      const userMessage = {
        id: createId(),
        role: 'user',
        content: text,
        createdAt: Date.now(),
      }

      setMessages((previous) => [...previous, userMessage])
      setDraft('')
      draftRef.current = ''
      setThinking(true)

      try {
        const history = messages
          .filter((item) => item.role === 'user' || item.role === 'assistant')
          .slice(-16)
          .map(({ role: itemRole, content }) => ({ role: itemRole, content }))
        const result = await getAssistantReply(text, {
          userName: user?.fullName || '',
          role,
          language,
          previousInteractionId: interactionId,
          history,
        })
        if (!mountedRef.current) return
        setInteractionId(result.interactionId || null)
        setMessages((previous) => [
          ...previous,
          { id: createId(), role: 'assistant', content: result.reply, createdAt: Date.now() },
        ])
      } catch {
        if (!mountedRef.current) return
        setMessages((previous) => [
          ...previous,
          {
            id: createId(),
            role: 'assistant',
            content: t('Sorry, something went wrong while preparing a reply. Please try again.'),
            createdAt: Date.now(),
          },
        ])
      } finally {
        if (mountedRef.current) {
          setThinking(false)
          window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
        }
      }
    },
    [thinking, listening, stopListening, user?.fullName, role, language, messages, interactionId, t],
  )

  function handleSubmit(event) {
    event.preventDefault()
    sendMessage(draft)
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault()
      sendMessage(draft)
    }
  }

  function handleNewChat() {
    stopListening()
    setVoiceError('')
    setMessages([welcomeMessage(firstName, isAdmin, t)])
    setInteractionId(null)
    setDraft('')
    draftRef.current = ''
    setThinking(false)
    inputRef.current?.focus({ preventScroll: true })
  }

  const showSuggestions = messages.length <= 1 && !thinking
  const canSend = draft.trim().length > 0 && !thinking
  const voiceStatus = voiceError
    ? { text: voiceError, isError: true }
    : listening
      ? { text: t('Listening... tap to stop'), isError: false }
      : null

  return (
    <section
      className={`ai-chat ai-chat--${variant}`}
      role={variant === 'panel' ? 'dialog' : undefined}
      aria-label={t('SmartEye AI Assistant')}
    >
      <header className="ai-chat__header">
        <div className="ai-chat__identity">
          <span className="ai-chat__avatar" aria-hidden="true">
            <LogoMark />
          </span>
          <div className="ai-chat__identity-text">
            <strong>SmartEye AI</strong>
            <span className="ai-chat__status">
              <i aria-hidden="true" />
              {isAdmin ? t('Admin console assistant') : t('Eye-health assistant')}
            </span>
          </div>
        </div>
        <div className="ai-chat__actions">
          <button
            type="button"
            className="ai-chat__icon-button"
            onClick={handleNewChat}
            aria-label={t('Start a new chat')}
            title={t('New chat')}
          >
            <TrashIcon />
          </button>
          {onClose ? (
            <button
              type="button"
              className="ai-chat__icon-button"
              onClick={onClose}
              aria-label={t('Close assistant')}
              title={t('Close')}
            >
              <CloseIcon />
            </button>
          ) : null}
        </div>
      </header>

      <div className="ai-chat__messages" ref={listRef} role="log" aria-live="polite" aria-relevant="additions">
        {messages.map((message) => (
          <div key={message.id} className={`ai-msg ai-msg--${message.role}`}>
            {message.role === 'assistant' ? (
              <span className="ai-msg__avatar" aria-hidden="true">
                <LogoMark />
              </span>
            ) : null}
            <div className="ai-msg__bubble">
              <p>{message.content}</p>
              <span className="ai-msg__time">{formatTime(message.createdAt, locale)}</span>
            </div>
          </div>
        ))}

        {showSuggestions ? (
          <div className="ai-chat__suggestions" aria-label={t('Suggested questions')}>
            <span className="ai-chat__suggestions-label">{t('Try asking')}</span>
            <div className="ai-chat__chips">
              {prompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="ai-chip"
                  onClick={() => sendMessage(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {thinking ? (
          <div className="ai-msg ai-msg--assistant">
            <span className="ai-msg__avatar" aria-hidden="true">
              <LogoMark />
            </span>
            <div
              className="ai-msg__bubble ai-msg__bubble--typing"
              aria-label={t('SmartEye AI is typing...')}
            >
              <span className="ai-typing-dot" />
              <span className="ai-typing-dot" />
              <span className="ai-typing-dot" />
            </div>
          </div>
        ) : null}
      </div>

      <form className="ai-chat__composer" onSubmit={handleSubmit}>
        <div className={`ai-chat__input-wrap${listening ? ' is-listening' : ''}`}>
          <textarea
            ref={inputRef}
            className="ai-chat__input"
            rows={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('Message SmartEye AI...')}
            aria-label={t('Message SmartEye AI')}
            maxLength={MAX_INPUT_LENGTH}
            disabled={listening}
          />
          <button
            type="button"
            className={`ai-chat__mic${listening ? ' is-listening' : ''}`}
            onClick={toggleListening}
            disabled={thinking}
            aria-label={listening ? t('Stop voice input') : t('Start voice input')}
            aria-pressed={listening}
            title={
              listening
                ? t('Stop voice input')
                : `${t('Start voice input')} (${language === 'ta' ? 'தமிழ்' : 'English'})`
            }
          >
            <MicIcon />
          </button>
          <button
            type="submit"
            className="ai-chat__send"
            disabled={!canSend}
            aria-label={t('Send message')}
            title={t('Send message')}
          >
            <SendIcon />
          </button>
        </div>
        <p
          className={`ai-chat__voice-status${voiceStatus ? ' is-visible' : ''}${
            voiceStatus?.isError ? ' is-error' : ''
          }`}
          role={voiceStatus?.isError ? 'alert' : 'status'}
          aria-live={voiceStatus?.isError ? 'assertive' : 'polite'}
        >
          {voiceStatus?.text || ''}
        </p>
        <p className="ai-chat__hint">
          {t(
            'SmartEye AI can make mistakes. It is not a substitute for professional medical advice.',
          )}
        </p>
      </form>
    </section>
  )
}
