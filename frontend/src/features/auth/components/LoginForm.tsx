import { useState, type FormEvent } from 'react'

import { ArrowRightIcon, UserIcon } from '@/components/icons'
import { PasswordInput } from '@/components/PasswordInput'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { useAuthentication } from '../hooks/useAuthentication'
import type { LoginFormValues } from '../types'

const EMPTY_LOGIN_FORM: LoginFormValues = {
  username: '',
  password: '',
  rememberMe: false,
}

/**
 * Form login. Setelah berhasil, tidak perlu pindah halaman secara manual:
 * <OnlyForGuests> yang akan otomatis mengarahkan pengguna ke halaman tujuannya.
 */
export function LoginForm() {
  const { logIn } = useAuthentication()

  const [loginForm, setLoginForm] = useState<LoginFormValues>(EMPTY_LOGIN_FORM)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [forgotPasswordHelpIsShown, setForgotPasswordHelpIsShown] = useState(false)

  function updateLoginForm(changes: Partial<LoginFormValues>) {
    setLoginForm((previousLoginForm) => ({ ...previousLoginForm, ...changes }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setIsSubmitting(true)
    setErrorMessage(null)

    try {
      await logIn(loginForm)
    } catch (error) {
      setErrorMessage(getReadableErrorMessage(error))
      setIsSubmitting(false)
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label className="form-field">
        <span>Username</span>
        <div className="input-box">
          <UserIcon size={19} />
          <input
            type="text"
            placeholder="Enter your username"
            autoComplete="username"
            autoFocus
            required
            value={loginForm.username}
            onChange={(event) => updateLoginForm({ username: event.target.value })}
          />
        </div>
      </label>

      <label className="form-field">
        <span>Password</span>
        <PasswordInput
          placeholder="Enter your password"
          value={loginForm.password}
          onChange={(newPassword) => updateLoginForm({ password: newPassword })}
        />
      </label>

      <div className="login-options">
        <label className="form-checkbox">
          <input
            type="checkbox"
            checked={loginForm.rememberMe}
            onChange={(event) => updateLoginForm({ rememberMe: event.target.checked })}
          />
          <span>Remember me</span>
        </label>
        <button
          type="button"
          className="forgot-password-link"
          aria-expanded={forgotPasswordHelpIsShown}
          aria-controls="forgot-password-help"
          onClick={() => setForgotPasswordHelpIsShown((wasShown) => !wasShown)}
        >
          Forgot password?
        </button>
      </div>

      {forgotPasswordHelpIsShown && (
        <p id="forgot-password-help" className="forgot-password-help">
          Password resets are handled by the IT team. Contact IT and mention your NDS username.
        </p>
      )}

      {errorMessage && (
        <p className="alert alert-error" role="alert">
          {errorMessage}
        </p>
      )}

      <button type="submit" className="button button-primary login-submit" disabled={isSubmitting}>
        {isSubmitting ? (
          <>
            <span className="spinner" />
            Signing in...
          </>
        ) : (
          <>
            Sign in
            <ArrowRightIcon />
          </>
        )}
      </button>
    </form>
  )
}
