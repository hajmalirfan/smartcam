import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthBackdrop from '../../components/common/AuthBackdrop'
import Brand from '../../components/common/Brand'
import {
  AlertIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  ShieldIcon,
  UserIcon,
} from '../../components/common/icons'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../i18n/LanguageContext'
import LanguageSwitcher from '../../components/common/LanguageSwitcher'
import { ApiError } from '../../services/api'
import { authService } from '../../services/authService'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
// At least 8 characters, containing at least one letter and one number.
const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d)[\s\S]{8,128}$/
const PASSWORD_HINT = 'At least 8 characters, including a letter and a number.'

const MESSAGES = {
  nameRequired: 'Please enter your full name.',
  emailRequired: 'Please enter your email address.',
  emailInvalid: 'Please enter a valid email address.',
  passwordRequired: 'Please enter a password.',
  passwordWeak: 'Password must be at least 8 characters and include a letter and a number.',
  confirmRequired: 'Please confirm your password.',
  confirmMismatch: 'Passwords do not match.',
  emailTaken: 'An account with this email already exists.',
  rateLimited: 'Too many attempts. Please try again later.',
  serverError: 'Something went wrong on our side. Please try again shortly.',
  generic: 'Something went wrong. Please try again.',
}

function destinationForRole(role) {
  if (role === 'admin') return '/admin'
  if (role === 'patient') return '/patient'
  return null
}

function describeRegisterError(error) {
  if (!(error instanceof ApiError)) return MESSAGES.generic

  const code = String(error.code || '').toUpperCase()

  if (code === 'EMAIL_ALREADY_REGISTERED' || error.status === 409) return MESSAGES.emailTaken
  if (code === 'WEAK_PASSWORD' || code === 'INVALID_FULL_NAME' || code === 'INVALID_EMAIL') {
    return error.message || MESSAGES.generic
  }
  if (error.status === 429) return MESSAGES.rateLimited
  if (error.status >= 500) return MESSAGES.serverError

  return error.message || MESSAGES.generic
}

function PasswordField({
  id,
  label,
  placeholder,
  value,
  onChange,
  error,
  hint,
  autoComplete,
  disabled,
  show,
  onToggleShow,
  inputRef,
}) {
  const { t } = useI18n()
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined

  return (
    <div className={`field field--password${error ? ' field--error' : ''}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="field-control">
        <span className="field-icon">
          <LockIcon />
        </span>
        <input
          ref={inputRef}
          id={id}
          name={id}
          type={show ? 'text' : 'password'}
          className="field-input"
          placeholder={placeholder}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={onToggleShow}
          aria-label={show ? t('Hide password') : t('Show password')}
          aria-pressed={show}
          disabled={disabled}
        >
          {show ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
      {error ? (
        <p className="field-error" id={`${id}-error`}>
          {t(error)}
        </p>
      ) : hint ? (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export default function Register() {
  const navigate = useNavigate()
  const { user, initializing } = useAuth()
  const { t } = useI18n()

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const nameRef = useRef(null)
  const emailRef = useRef(null)
  const passwordRef = useRef(null)
  const confirmRef = useRef(null)

  // A signed-in visitor has no reason to see the registration form.
  useEffect(() => {
    if (!initializing && user) {
      const target = destinationForRole(user.role)
      if (target) navigate(target, { replace: true })
    }
  }, [initializing, user, navigate])

  function clearFieldError(key) {
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }))
    if (formError) setFormError('')
  }

  function validate() {
    const errors = {}
    const trimmedName = fullName.trim()
    const trimmedEmail = email.trim()

    if (!trimmedName) errors.fullName = MESSAGES.nameRequired

    if (!trimmedEmail) errors.email = MESSAGES.emailRequired
    else if (!EMAIL_PATTERN.test(trimmedEmail)) errors.email = MESSAGES.emailInvalid

    if (!password) errors.password = MESSAGES.passwordRequired
    else if (!PASSWORD_PATTERN.test(password)) errors.password = MESSAGES.passwordWeak

    if (!confirmPassword) errors.confirmPassword = MESSAGES.confirmRequired
    else if (confirmPassword !== password) errors.confirmPassword = MESSAGES.confirmMismatch

    return errors
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return

    setFormError('')
    const errors = validate()
    setFieldErrors(errors)

    if (Object.keys(errors).length > 0) {
      const refs = {
        fullName: nameRef,
        email: emailRef,
        password: passwordRef,
        confirmPassword: confirmRef,
      }
      const firstInvalid = ['fullName', 'email', 'password', 'confirmPassword'].find(
        (key) => errors[key],
      )
      refs[firstInvalid]?.current?.focus()
      return
    }

    setSubmitting(true)

    try {
      const trimmedName = fullName.trim().replace(/\s+/g, ' ')
      const trimmedEmail = email.trim()

      await authService.register({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
      })

      // Account now exists in PostgreSQL — send the user to sign in with the
      // same credentials, with the email pre-filled.
      navigate('/login', {
        replace: true,
        state: { registered: true, email: trimmedEmail.toLowerCase() },
      })
    } catch (error) {
      setFormError(describeRegisterError(error))
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-shell auth-shell--register">
      <AuthBackdrop />
      <div className="auth-lang">
        <LanguageSwitcher />
      </div>

      <section className="login-card login-card--register" aria-labelledby="register-heading">
        <Brand />

        <div className="login-intro">
          <h1 id="register-heading">{t('Create your account')}</h1>
          <p>{t('Register as a patient to start screening your eyes with SmartEye.')}</p>
        </div>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className={`field${fieldErrors.fullName ? ' field--error' : ''}`}>
            <label className="field-label" htmlFor="fullName">
              {t('Full Name')}
            </label>
            <div className="field-control">
              <span className="field-icon">
                <UserIcon />
              </span>
              <input
                ref={nameRef}
                id="fullName"
                name="fullName"
                type="text"
                className="field-input"
                placeholder={t('Enter your full name')}
                autoComplete="name"
                maxLength={120}
                value={fullName}
                onChange={(event) => {
                  setFullName(event.target.value)
                  clearFieldError('fullName')
                }}
                disabled={submitting}
                aria-invalid={fieldErrors.fullName ? 'true' : 'false'}
                aria-describedby={fieldErrors.fullName ? 'fullName-error' : undefined}
                autoFocus
              />
            </div>
            {fieldErrors.fullName ? (
              <p className="field-error" id="fullName-error">
                {t(fieldErrors.fullName)}
              </p>
            ) : null}
          </div>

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
                onChange={(event) => {
                  setEmail(event.target.value)
                  clearFieldError('email')
                }}
                disabled={submitting}
                aria-invalid={fieldErrors.email ? 'true' : 'false'}
                aria-describedby={fieldErrors.email ? 'email-error' : undefined}
              />
            </div>
            {fieldErrors.email ? (
              <p className="field-error" id="email-error">
                {t(fieldErrors.email)}
              </p>
            ) : null}
          </div>

          <PasswordField
            id="password"
            label={t('Password')}
            placeholder={t('Create a password')}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              clearFieldError('password')
              // Re-check the match as soon as the user edits either password field.
              if (fieldErrors.confirmPassword && confirmPassword === event.target.value) {
                setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }))
              }
            }}
            error={fieldErrors.password}
            hint={t(PASSWORD_HINT)}
            autoComplete="new-password"
            disabled={submitting}
            show={showPassword}
            onToggleShow={() => setShowPassword((visible) => !visible)}
            inputRef={passwordRef}
          />

          <PasswordField
            id="confirmPassword"
            label={t('Confirm Password')}
            placeholder={t('Re-enter your password')}
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value)
              clearFieldError('confirmPassword')
            }}
            error={fieldErrors.confirmPassword}
            autoComplete="new-password"
            disabled={submitting}
            show={showConfirmPassword}
            onToggleShow={() => setShowConfirmPassword((visible) => !visible)}
            inputRef={confirmRef}
          />

          {formError ? (
            <div className="form-alert form-alert--error" role="alert">
              <AlertIcon />
              <span>{t(formError)}</span>
            </div>
          ) : null}

          <button type="submit" className="submit-button" disabled={submitting} aria-busy={submitting}>
            {submitting ? (
              <>
                <span className="spinner" aria-hidden="true" />
                <span>{t('Creating account...')}</span>
              </>
            ) : (
              t('Create Account')
            )}
          </button>
        </form>

        <p className="signup-row">
          {t('Already have an account?')} <Link to="/login">{t('Sign In')}</Link>
        </p>

        <p className="trust-note">
          <ShieldIcon />
          <span>{t('Your privacy matters. Your health information is protected.')}</span>
        </p>
      </section>
    </main>
  )
}
