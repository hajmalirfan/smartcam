import ta from './ta'
import { translateBackendText } from './backend'

/** Language codes supported by the interface. */
export const SUPPORTED_LANGUAGES = ['en', 'ta']

const LOCALES = {
  en: 'en-US',
  ta: 'ta-IN',
}

/** Module-level mirror of the React language state for non-hook helpers. */
let activeLanguage = 'en'

export function normalizeLanguage(value) {
  return value === 'ta' ? 'ta' : 'en'
}

export function setActiveLanguage(value) {
  activeLanguage = normalizeLanguage(value)
}

export function getActiveLanguage() {
  return activeLanguage
}

export function getLocale(language = activeLanguage) {
  return LOCALES[normalizeLanguage(language)]
}

/**
 * Translate an English source string into the requested language.
 * English is the source language, so it is returned unchanged apart from
 * `{placeholder}` interpolation. Unknown Tamil keys fall back to English.
 */
export function translateText(language, text, params) {
  if (text === null || text === undefined) return ''
  const source = String(text)
  const template =
    normalizeLanguage(language) === 'ta' && typeof ta[source] === 'string' ? ta[source] : source

  if (!params) return template

  return template.replace(/\{(\w+)\}/g, (match, key) =>
    params[key] === undefined || params[key] === null ? match : String(params[key]),
  )
}

/** Translation for services and utility modules outside React components. */
export function translateCurrent(text, params) {
  return translateText(activeLanguage, text, params)
}

/** Translate backend-generated screening text (static or patterned). */
export function translateBackend(language, text) {
  return translateBackendText(text, language)
}

export { ta, translateBackendText }
