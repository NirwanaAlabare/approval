import { useState, type FormEvent } from 'react'

import { PasswordInput } from '@/components/PasswordInput'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { changePasswordOfLoggedInUser } from '../api/authApi'
import type { ChangePasswordFormValues } from '../types'

const EMPTY_CHANGE_PASSWORD_FORM: ChangePasswordFormValues = {
  currentPassword: '',
  newPassword: '',
  newPasswordConfirmation: '',
}

export function ChangePasswordForm() {
  const [passwordForm, setPasswordForm] = useState<ChangePasswordFormValues>(EMPTY_CHANGE_PASSWORD_FORM)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  function updatePasswordForm(changes: Partial<ChangePasswordFormValues>) {
    setPasswordForm((previousPasswordForm) => ({ ...previousPasswordForm, ...changes }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setErrorMessage(null)
    setSuccessMessage(null)

    const confirmationDoesNotMatch = passwordForm.newPassword !== passwordForm.newPasswordConfirmation
    if (confirmationDoesNotMatch) {
      setErrorMessage('The confirmation does not match the new password.')
      return
    }

    setIsSubmitting(true)

    try {
      await changePasswordOfLoggedInUser(passwordForm)
      setSuccessMessage('Password changed. Use your new password the next time you sign in.')
      setPasswordForm(EMPTY_CHANGE_PASSWORD_FORM)
    } catch (error) {
      setErrorMessage(getReadableErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      {errorMessage && <p className="alert alert-error">{errorMessage}</p>}
      {successMessage && <p className="alert alert-success">{successMessage}</p>}

      <label className="form-field">
        <span>Current password</span>
        <PasswordInput
          placeholder="Enter your current password"
          value={passwordForm.currentPassword}
          onChange={(newValue) => updatePasswordForm({ currentPassword: newValue })}
        />
      </label>

      <label className="form-field">
        <span>New password</span>
        <PasswordInput
          placeholder="Enter a new password"
          autoComplete="new-password"
          value={passwordForm.newPassword}
          onChange={(newValue) => updatePasswordForm({ newPassword: newValue })}
        />
      </label>

      <label className="form-field">
        <span>Confirm new password</span>
        <PasswordInput
          placeholder="Type the new password again"
          autoComplete="new-password"
          value={passwordForm.newPasswordConfirmation}
          onChange={(newValue) => updatePasswordForm({ newPasswordConfirmation: newValue })}
        />
      </label>

      <div>
        <button type="submit" className="button button-primary" disabled={isSubmitting}>
          {isSubmitting ? 'Saving...' : 'Save password'}
        </button>
      </div>
    </form>
  )
}
