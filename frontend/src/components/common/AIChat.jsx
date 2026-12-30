import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { CloseIcon, SendIcon, SparklesIcon, TrashIcon } from './icons'
import { getAssistantReply, getSuggestedPrompts } from '../../services/aiAssistant'

const MAX_STORED_MESSAGES = 60

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function formatTime(timestamp) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function welcomeMessage(firstName, isAdmin) {
  return {
    id: createId(),
    role: 'assistant',
    content: isAdmin
      ? `Hi${firstName ? ` ${firstName}` : ''}! I'm SmartEye AI, your admin console assistant.\n\nAsk me how to use the dashboard, manage user accounts, work through the review queue, or anything about eye screening.`
      : `Hi${firstName ? ` ${firstName}` : ''}! I'm SmartEye AI, your eye-health assistant.\n\nAsk me anything about eye screening, understanding your report or keeping your eyes healthy.`,
    createdAt: Date.now(),
  }
}

function loadMessages(storageKey, firstName, isAdmin) {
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
  return [welcomeMessage(firstName, isAdmin)]
}

/**
 * ChatGPT-style conversation surface, rendered either as a floating panel
 * (`variant="panel"`) or as the full-height card on the AI Assistant page.
 * `audience="admin"` switches the greeting, suggestions and knowledge base to
 * the administrator console; the default keeps the patient experience.
 */
export default function AIChat({ variant = 'panel', audience = 'patient', onClose }) {
  const { user } = useAuth()
  const firstName = (user?.fullName || '').trim().split(/\s+/)[0] || ''
  const isAdmin = audience === 'admin'
  const role = isAdmin ? 'admin' : 'patient'

  const storageKey = useMemo(
    () => `smarteye.assistant.v1.${isAdmin ? 'admin.' : ''}${user?.email || 'guest'}`,
    [isAdmin, user?.email],
  )
  const prompts = useMemo(() => getSuggestedPrompts(role), [role])

  const [messages, setMessages] = useState(() => loadMessages(storageKey, firstName, isAdmin))
  const [draft, setDraft] = useState('')
  const [thinking, setThinking] = useState(false)

  const listRef = useRef(null)
  const inputRef = useRef(null)
  const mountedRef = useRef(true)

  // Reload the conversation if the signed-in account or audience changes.
  useEffect(() => {
    setMessages(loadMessages(storageKey, firstName, isAdmin))
    setDraft('')
    setThinking(false)
  }, [storageKey, firstName, isAdmin])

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

  const sendMessage = useCallback(
    async (rawText) => {
      const text = String(rawText || '').trim()
      if (!text || thinking) return

      const userMessage = {
        id: createId(),
        role: 'user',
        content: text,
        createdAt: Date.now(),
      }

      setMessages((previous) => [...previous, userMessage])
      setDraft('')
      setThinking(true)

      try {
        const reply = await getAssistantReply(text, {
          userName: user?.fullName || '',
          role,
        })
        if (!mountedRef.current) return
        setMessages((previous) => [
          ...previous,
          { id: createId(), role: 'assistant', content: reply, createdAt: Date.now() },
        ])
      } catch {
        if (!mountedRef.current) return
        setMessages((previous) => [
          ...previous,
          {
            id: createId(),
            role: 'assistant',
            content: 'Sorry, something went wrong while preparing a reply. Please try again.',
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
    [thinking, user?.fullName, role],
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
    setMessages([welcomeMessage(firstName, isAdmin)])
    setDraft('')
    setThinking(false)
    inputRef.current?.focus({ preventScroll: true })
  }

  const showSuggestions = messages.length <= 1 && !thinking
  const canSend = draft.trim().length > 0 && !thinking

  return (
    <section
      className={`ai-chat ai-chat--${variant}`}
      role={variant === 'panel' ? 'dialog' : undefined}
      aria-label="SmartEye AI Assistant"
    >
      <header className="ai-chat__header">
        <div className="ai-chat__identity">
          <span className="ai-chat__avatar" aria-hidden="true">
            <SparklesIcon />
          </span>
          <div className="ai-chat__identity-text">
            <strong>SmartEye AI</strong>
            <span className="ai-chat__status">
              <i aria-hidden="true" />
              {isAdmin ? 'Admin console assistant' : 'Eye-health assistant'}
            </span>
          </div>
        </div>
        <div className="ai-chat__actions">
          <button
            type="button"
            className="ai-chat__icon-button"
            onClick={handleNewChat}
            aria-label="Start a new chat"
            title="New chat"
          >
            <TrashIcon />
          </button>
          {onClose ? (
            <button
              type="button"
              className="ai-chat__icon-button"
              onClick={onClose}
              aria-label="Close assistant"
              title="Close"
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
                <SparklesIcon />
              </span>
            ) : null}
            <div className="ai-msg__bubble">
              <p>{message.content}</p>
              <span className="ai-msg__time">{formatTime(message.createdAt)}</span>
            </div>
          </div>
        ))}

        {showSuggestions ? (
          <div className="ai-chat__suggestions" aria-label="Suggested questions">
            <span className="ai-chat__suggestions-label">Try asking</span>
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
              <SparklesIcon />
            </span>
            <div className="ai-msg__bubble ai-msg__bubble--typing" aria-label="SmartEye AI is typing">
              <span className="ai-typing-dot" />
              <span className="ai-typing-dot" />
              <span className="ai-typing-dot" />
            </div>
          </div>
        ) : null}
      </div>

      <form className="ai-chat__composer" onSubmit={handleSubmit}>
        <div className="ai-chat__input-wrap">
          <textarea
            ref={inputRef}
            className="ai-chat__input"
            rows={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message SmartEye AI..."
            aria-label="Message SmartEye AI"
            maxLength={2000}
          />
          <button
            type="submit"
            className="ai-chat__send"
            disabled={!canSend}
            aria-label="Send message"
            title="Send message"
          >
            <SendIcon />
          </button>
        </div>
        <p className="ai-chat__hint">
          SmartEye AI can make mistakes. It is not a substitute for professional medical advice.
        </p>
      </form>
    </section>
  )
}
