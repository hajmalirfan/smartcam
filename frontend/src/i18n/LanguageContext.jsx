import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  ensureTamilLoaded,
  getLocale,
  isTamilLoaded,
  normalizeLanguage,
  setActiveLanguage,
  translateBackendText,
  translateText,
} from './index'

const LanguageContext = createContext(null)

const STORAGE_KEY = 'smarteye.language'

function readInitialLanguage() {
  try {
    return normalizeLanguage(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return 'en'
  }
}

/**
 * Holds the active UI language (English or Tamil) and exposes a `t()` helper
 * that looks up English source strings in the Tamil dictionary.
 */
export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(readInitialLanguage)
  // Re-render once the lazily loaded Tamil dictionary is ready.
  const [dictionaryVersion, setDictionaryVersion] = useState(0)

  // Keep non-hook helpers (date formatting, API error messages) in sync during render.
  setActiveLanguage(language)

  useEffect(() => {
    setActiveLanguage(language)
    document.documentElement.lang = language
    try {
      window.localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // Storage can be unavailable (private mode). The switch still works in memory.
    }
  }, [language])

  useEffect(() => {
    if (language !== 'ta' || isTamilLoaded()) return undefined
    let cancelled = false
    ensureTamilLoaded()
      .then(() => {
        if (!cancelled) setDictionaryVersion((version) => version + 1)
      })
      .catch(() => {
        // On failure the UI simply keeps English strings.
      })
    return () => {
      cancelled = true
    }
  }, [language])

  const setLanguage = useCallback((next) => {
    setLanguageState(normalizeLanguage(next))
  }, [])

  const toggleLanguage = useCallback(() => {
    setLanguageState((previous) => (normalizeLanguage(previous) === 'ta' ? 'en' : 'ta'))
  }, [])

  const t = useCallback(
    (text, params) => translateText(language, text, params),
    // dictionaryVersion forces a new callback after the Tamil chunk loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language, dictionaryVersion],
  )
  const bt = useCallback(
    (text) => translateBackendText(text, language),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language, dictionaryVersion],
  )

  const value = useMemo(
    () => ({
      language,
      locale: getLocale(language),
      speechLanguage: language === 'ta' ? 'ta-IN' : 'en-IN',
      setLanguage,
      toggleLanguage,
      t,
      bt,
    }),
    [language, setLanguage, toggleLanguage, t, bt],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useI18n() {
  const context = useContext(LanguageContext)
  if (!context) throw new Error('useI18n must be used within a LanguageProvider')
  return context
}
