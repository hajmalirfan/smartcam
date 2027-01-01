import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { tokenStore } from '../services/api'
import { authService } from '../services/authService'

const AuthContext = createContext(null)

function readCachedUser() {
  const user = tokenStore.read()?.user
  return user && typeof user === 'object' && user.role ? user : null
}

export function AuthProvider({ children }) {
  // Optimistically start from the cached profile (if tokens exist) to avoid
  // blocking the first paint on a round-trip to /auth/me.
  const [user, setUser] = useState(readCachedUser)
  const [initializing, setInitializing] = useState(() => {
    return Boolean(readCachedUser()) ? false : authService.hasStoredSession()
  })

  // Revalidate the session on first load by asking the backend who the token belongs to.
  useEffect(() => {
    let cancelled = false

    async function restoreSession() {
      if (!authService.hasStoredSession()) {
        if (!cancelled) {
          setUser(null)
          setInitializing(false)
        }
        return
      }

      try {
        const currentUser = await authService.getCurrentUser()
        tokenStore.update({ user: currentUser })
        if (!cancelled) setUser(currentUser)
      } catch {
        authService.clearSession()
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setInitializing(false)
      }
    }

    restoreSession()
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const { user: authenticatedUser } = await authService.login(credentials)
    setUser(authenticatedUser)
    return authenticatedUser
  }, [])

  const logout = useCallback(async () => {
    try {
      await authService.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      initializing,
      login,
      logout,
    }),
    [user, initializing, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
