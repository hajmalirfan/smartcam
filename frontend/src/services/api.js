import { translateCurrent } from '../i18n'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '')

const STORAGE_KEY = 'smarteye.auth'

/**
 * Error thrown for every failed API call so UI layers can rely on a single shape.
 * `status` is the HTTP status (0 for network failures), `code` is an optional
 * machine-readable code returned by the backend (e.g. ACCOUNT_DISABLED).
 */
export class ApiError extends Error {
  constructor(message, { status = 0, code = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

function activeStorage() {
  if (window.localStorage.getItem(STORAGE_KEY)) return window.localStorage
  if (window.sessionStorage.getItem(STORAGE_KEY)) return window.sessionStorage
  return null
}

/**
 * Token store backed by localStorage ("Remember me") or sessionStorage.
 * Tokens are kept under one key so reads are simple and clearing is atomic.
 */
export const tokenStore = {
  read() {
    const storage = activeStorage()
    if (!storage) return null
    try {
      const value = JSON.parse(storage.getItem(STORAGE_KEY))
      return value && typeof value === 'object' ? value : null
    } catch {
      storage.removeItem(STORAGE_KEY)
      return null
    }
  },

  save(tokens, remember = false) {
    this.clear()
    const storage = remember ? window.localStorage : window.sessionStorage
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...tokens }))
  },

  update(tokens) {
    const storage = activeStorage()
    if (!storage) return
    const current = this.read() || {}
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...tokens }))
  },

  clear() {
    window.localStorage.removeItem(STORAGE_KEY)
    window.sessionStorage.removeItem(STORAGE_KEY)
  },
}

function unwrap(payload) {
  return payload && typeof payload === 'object' && payload.data && typeof payload.data === 'object'
    ? payload.data
    : payload
}

/** Accepts { access_token, refresh_token } or { tokens: { access_token, refresh_token } }. */
export function extractTokens(payload) {
  const data = unwrap(payload)
  const source = data?.tokens && typeof data.tokens === 'object' ? data.tokens : data
  return {
    accessToken: source?.access_token ?? source?.accessToken ?? null,
    refreshToken: source?.refresh_token ?? source?.refreshToken ?? null,
  }
}

async function parseError(response) {
  let payload = null
  try {
    payload = await response.json()
  } catch {
    // Non-JSON error body (proxy error, empty response, ...) — fall back to status text.
  }

  const detail = payload?.detail ?? payload
  let message = ''
  let code = null

  if (typeof detail === 'string') {
    message = detail
  } else if (Array.isArray(detail)) {
    // FastAPI validation errors: [{ loc, msg, type }, ...]
    message = translateCurrent('Please check the information you entered.')
  } else if (detail && typeof detail === 'object') {
    message = detail.message || detail.msg || ''
    code = detail.code || null
  }

  if (!code && typeof payload?.code === 'string') code = payload.code

  return new ApiError(message || response.statusText || translateCurrent('Request failed.'), {
    status: response.status,
    code,
  })
}

async function send(path, { method = 'GET', body, headers, signal, accessToken } = {}) {
  const finalHeaders = { Accept: 'application/json', ...headers }
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData

  if (body !== undefined && !isFormData) finalHeaders['Content-Type'] = 'application/json'
  if (accessToken) finalHeaders.Authorization = `Bearer ${accessToken}`

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: finalHeaders,
      body: body === undefined || isFormData ? body : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(
      translateCurrent('Unable to reach the server. Please check your connection and try again.'),
      { code: 'NETWORK_ERROR' },
    )
  }

  return response
}

async function readBody(response) {
  if (response.status === 204) return null
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

let refreshInFlight = null

async function refreshAccessToken() {
  const tokens = tokenStore.read()
  if (!tokens?.refreshToken) return null

  // Collapse concurrent refreshes (e.g. several widgets loading at once).
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const response = await send('/auth/refresh', {
          method: 'POST',
          body: { refresh_token: tokens.refreshToken },
        })
        if (!response.ok) return null
        const next = extractTokens(await response.json())
        if (!next.accessToken) return null
        tokenStore.update({
          accessToken: next.accessToken,
          refreshToken: next.refreshToken || tokens.refreshToken,
        })
        return next.accessToken
      } catch {
        return null
      } finally {
        refreshInFlight = null
      }
    })()
  }

  return refreshInFlight
}

/**
 * JSON fetch wrapper for the SmartEye FastAPI backend.
 *
 * @param {string} path      Path relative to VITE_API_BASE_URL, e.g. "/auth/login"
 * @param {object} options   method, body, headers, signal, auth (default true)
 * @throws {ApiError}
 */
export async function apiRequest(path, { auth = true, ...options } = {}) {
  const tokens = auth ? tokenStore.read() : null
  let response = await send(path, { ...options, accessToken: tokens?.accessToken })

  if (response.status === 401 && auth && tokens?.refreshToken) {
    const accessToken = await refreshAccessToken()
    if (accessToken) {
      response = await send(path, { ...options, accessToken })
    } else if (auth) {
      // Refresh token is no longer valid — force a clean sign-in.
      tokenStore.clear()
    }
  }

  if (!response.ok) throw await parseError(response)
  return readBody(response)
}

/**
 * Authenticated binary fetch (e.g. a private screening image). Returns a Blob.
 * Refresh handling mirrors apiRequest so expired access tokens recover silently.
 */
export async function apiBlob(path, { auth = true, signal } = {}) {
  const tokens = auth ? tokenStore.read() : null
  let response = await send(path, { signal, accessToken: tokens?.accessToken })

  if (response.status === 401 && auth && tokens?.refreshToken) {
    const accessToken = await refreshAccessToken()
    if (accessToken) {
      response = await send(path, { signal, accessToken })
    } else if (auth) {
      tokenStore.clear()
    }
  }

  if (!response.ok) throw await parseError(response)
  return response.blob()
}

export { API_BASE_URL }
