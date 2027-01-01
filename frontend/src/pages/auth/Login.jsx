import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthBackdrop from '../../components/common/AuthBackdrop'
import Brand from '../../components/common/Brand'
import {
  AlertIcon,
  CheckCircleIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  InfoIcon,
  LockIcon,
  MailIcon,
  ShieldIcon,
} from '../../components/common/icons'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
import LanguageSwitcher from '../../components/common/LanguageSwitcher'
import { ApiError } from '../../services/api'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const MESSAGES = {
  emailRequired: 'Please enter your email address.',
  emailInvalid: 'Please enter a valid email address.',
  passwordRequired: 'Please enter your password.',
  wrongCredentials: 'Invalid email or password.',
  accountInactive: 'Your account is currently inactive.',
  success: 'Login successful. Redirecting...',
  rateLimited: 'Too many login attempts. Please try again later.',
  serverError: 'Something went wrong on our side. Please try again shortly.',
  generic: 'Something went wrong. Please try again.',
  forgotNotice: 'Password reset is not set up yet. Please contact your SmartEye administrator for help.',
  signInToContinue: 'Please sign in to continue.',
  accountCreated: 'Account created successfully. Please sign in with your new credentials.',
}

/**
 * Maps the authenticated user to their home screen using ONLY the role returned
 * by the backend. Unknown roles are rejected rather than given a default area.
 */
function destinationForRole(role) {
  if (role === 'admin') return '/admin'
  if (role === 'patient') return '/patient'
  return null
}

function describeAuthError(error) {
  if (!(error instanceof ApiError)) return MESSAGES.generic

  const code = String(error.code || '').toUpperCase()

  if (code === 'ACCOUNT_DISABLED' || code === 'ACCOUNT_INACTIVE' || code === 'USER_INACTIVE') {
    return MESSAGES.accountInactive
  }
  if (error.status === 429) return MESSAGES.rateLimited
  if (error.status === 401) return MESSAGES.wrongCredentials
  if (error.status === 403) return MESSAGES.accountInactive
  if (error.status >= 500) return MESSAGES.serverError
  if (code === 'INVALID_RESPONSE') return MESSAGES.generic

  return error.message || MESSAGES.generic
}

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, initializing, login } = useAuth()
  const { t } = useI18n()

  // When arriving from the registration page the email is pre-filled and a
  // confirmation notice is shown so the user can sign in immediately.
  const [email, setEmail] = useState(() => location.state?.email ?? '')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [formNotice, setFormNotice] = useState(() => {
    if (location.state?.registered) return MESSAGES.accountCreated
    if (location.state?.from) return MESSAGES.signInToContinue
    return ''
  })
  const [status, setStatus] = useState('idle') // 'idle' | 'submitting' | 'success'

  const emailRef = useRef(null)
  const passwordRef = useRef(null)
  const redirectTimer = useRef(null)

  const busy = status !== 'idle'

  // Someone who is already signed in should never see the login form.
  useEffect(() => {
    if (!initializing && user && status === 'idle') {
      const target = destinationForRole(user.role)
      if (target) navigate(target, { replace: true })
    }
  }, [initializing, user, status, navigate])

  // Always clear the redirect timer when the page unmounts.
  useEffect(() => () => window.clearTimeout(redirectTimer.current), [])

  function validate() {
    const errors = {}
    const trimmedEmail = email.trim()

    if (!trimmedEmail) errors.email = MESSAGES.emailRequired
    else if (!EMAIL_PATTERN.test(trimmedEmail)) errors.email = MESSAGES.emailInvalid

    if (!password) errors.password = MESSAGES.passwordRequired

    return errors
  }

  function handleEmailChange(event) {
    setEmail(event.target.value)
    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }))
    if (formError) setFormError('')
  }

  function handlePasswordChange(event) {
    setPassword(event.target.value)
    if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }))
    if (formError) setFormError('')
  }

  function handleForgotPassword() {
    setFormError('')
    setFormNotice(MESSAGES.forgotNotice)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return

    setFormNotice('')
    setFormError('')

    const errors = validate()
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      ;(errors.email ? emailRef : passwordRef).current?.focus()
      return
    }

    setStatus('submitting')

    try {
      const { user: authenticatedUser } = await login({
        email: email.trim(),
        password,
        remember,
      })

      // Destination is derived exclusively from the role the backend returned.
      const target = destinationForRole(authenticatedUser?.role)
      if (!target) {
        setStatus('idle')
        setFormError(MESSAGES.wrongCredentials)
        return
      }

      setStatus('success')
      redirectTimer.current = window.setTimeout(() => {
        navigate(target, { replace: true })
      }, 700)
    } catch (error) {
      setStatus('idle')
      setFormError(describeAuthError(error))
    }
  }

  return (
    <main className="auth-shell">
      <AuthBackdrop />
      <div className="auth-lang">
        <LanguageSwitcher />
      </div>

      <section className="login-card" aria-labelledby="login-heading">
        <Brand />

        <div className="login-intro">
          <h1 id="login-heading">{t('Welcome Back')}</h1>
          <p>{t('Sign in to access your eye screening dashboard.')}</p>
        </div>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className={`field${fieldErrors.email ? ' field--error' : ''}`}>
            <label className="field-label" htmlFor="email">
              {t('Email Address')}
            </label>
            <div className="field-control">
              <span className="field-icon">
                <MailIcon />
              </span>
              <input
                ref={emailRef}
                id="email"
                name="email"
                type="email"
                className="field-input"
                placeholder={t('Enter your email address')}
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck="false"
                value={email}
                onChange={handleEmailChange}
                disabled={busy}
                aria-invalid={fieldErrors.email ? 'true' : 'false'}
                aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                autoFocus
              />
            </div>
            {fieldErrors.email ? (
              <p className="field-error" id="email-error">
                {t(fieldErrors.email)}
              </p>
            ) : null}
          </div>

          <div className={`field field--password${fieldErrors.password ? ' field--error' : ''}`}>
            <label className="field-label" htmlFor="password">
              {t('Password')}
            </label>
            <div className="field-control">
              <span className="field-icon">
                <LockIcon />
              </span>
              <input
                ref={passwordRef}
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="field-input"
                placeholder={t('Enter your password')}
                autoComplete="current-password"
                value={password}
                onChange={handlePasswordChange}
                disabled={busy}
                aria-invalid={fieldErrors.password ? 'true' : 'false'}
                aria-describedby={fieldErrors.password ? 'password-error' : undefined}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? t('Hide password') : t('Show password')}
                aria-pressed={showPassword}
                disabled={busy}
              >
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            {fieldErrors.password ? (
              <p className="field-error" id="password-error">
                {t(fieldErrors.password)}
              </p>
            ) : null}
          </div>

          <div className="form-row">
            <label className="checkbox" htmlFor="remember">
              <input
                id="remember"
                name="remember"
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
                disabled={busy}
              />
              <span>{t('Remember me')}</span>
            </label>
            <button type="button" className="link-button" onClick={handleForgotPassword}>
              {t('Forgot Password?')}
            </button>
          </div>

          {formError ? (
            <div className="form-alert form-alert--error" role="alert">
              <AlertIcon />
              <span>{t(formError)}</span>
            </div>
          ) : null}

          {formNotice ? (
            <div className="form-alert form-alert--info" role="status">
              <InfoIcon />
              <span>{t(formNotice)}</span>
            </div>
          ) : null}

          {status === 'success' ? (
            <div className="form-alert form-alert--success" role="status">
              <CheckCircleIcon />
              <span>{t('Login successful. Redirecting...')}</span>
            </div>
          ) : null}

          <button
            type="submit"
            className={`submit-button${status === 'success' ? ' submit-button--success' : ''}`}
            disabled={busy}
            aria-busy={status === 'submitting'}
          >
            {status === 'submitting' ? (
              <>
                <span className="spinner" aria-hidden="true" />
                <span>{t('Signing in...')}</span>
              </>
            ) : status === 'success' ? (
              <>
                <CheckIcon className="submit-button__icon" />
                <span>{t('Signed In')}</span>
              </>
            ) : (
              t('Sign In')
            )}
          </button>
        </form>

        <p className="signup-row">
          {t("Don't have an account?")} <Link to="/register">{t('Create an account')}</Link>
        </p>

        <p className="trust-note">
          <ShieldIcon />
          <span>{t('Your privacy matters. Your health information is protected.')}</span>
        </p>
      </section>
    </main>
  )
}
