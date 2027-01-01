import { ApiError, apiRequest, extractTokens, tokenStore } from './api'

function unwrap(payload) {
  return payload && typeof payload === 'object' && payload.data && typeof payload.data === 'object'
    ? payload.data
    : payload
}

/**
 * The role is always taken from the backend response. The frontend never sends
 * a role when logging in and never upgrades a user's role locally.
 */
function normalizeUser(payload) {
  const data = unwrap(payload)
  const user = data?.user ?? data
  if (!user || typeof user !== 'object' || !user.role) return null

  return {
    id: user.id ?? null,
    email: user.email ?? '',
    fullName: user.full_name ?? user.fullName ?? '',
    role: String(user.role).toLowerCase(),
    isActive: user.is_active ?? user.isActive ?? true,
    createdAt: user.created_at ?? user.createdAt ?? null,
  }
}

export const authService = {
  hasStoredSession() {
    const tokens = tokenStore.read()
    return Boolean(tokens?.accessToken || tokens?.refreshToken)
  },

  /**
   * POST /auth/register
   * The backend always creates the account with the "patient" role; no role is
   * sent from the frontend. New accounts can sign in immediately afterwards.
   */
  async register({ fullName, email, password }) {
    const payload = await apiRequest('/auth/register', {
      method: 'POST',
      auth: false,
      body: {
        full_name: fullName,
        email,
        password,
      },
    })

    const data = unwrap(payload)
    return data?.user ?? data
  },

  /**
   * POST /auth/login
   *
   * All active users receive tokens after their email and password are verified.
   */
  async login({ email, password, remember = false }) {
    const payload = await apiRequest('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email, password },
    })

    const { accessToken, refreshToken } = extractTokens(payload)
    const user = normalizeUser(payload)

    if (!accessToken || !user) {
      throw new ApiError('Unexpected response from the server. Please try again.', {
        code: 'INVALID_RESPONSE',
      })
    }

    // Cache the profile alongside the tokens so a page reload can render the
    // signed-in UI immediately while /auth/me revalidates in the background.
    tokenStore.save({ accessToken, refreshToken, user }, remember)
    return { user }
  },

  /** GET /auth/me — restores the session from the server's view of the token. */
  async getCurrentUser() {
    const payload = await apiRequest('/auth/me')
    const user = normalizeUser(payload)
    if (!user) {
      throw new ApiError('Unexpected response from the server.', { code: 'INVALID_RESPONSE' })
    }
    return user
  },

  /** POST /auth/logout — revokes the refresh token server-side, then clears local tokens. */
  async logout() {
    const tokens = tokenStore.read()
    try {
      if (tokens?.accessToken) {
        await apiRequest('/auth/logout', {
          method: 'POST',
          body: { refresh_token: tokens.refreshToken ?? null },
        })
      }
    } catch {
      // Even if the server cannot be reached, the local session must be cleared.
    } finally {
      tokenStore.clear()
    }
  },

  clearSession() {
    tokenStore.clear()
  },
}
