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
      setErrorMessage('Konfirmasi password baru tidak sama dengan password baru.')
      return
    }

    setIsSubmitting(true)

    try {
      await changePasswordOfLoggedInUser(passwordForm)
      setSuccessMessage('Password berhasil diganti. Gunakan password baru saat login berikutnya.')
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
        <span>Password saat ini</span>
        <PasswordInput
          placeholder="Masukkan password saat ini"
          value={passwordForm.currentPassword}
          onChange={(newValue) => updatePasswordForm({ currentPassword: newValue })}
        />
      </label>

      <label className="form-field">
        <span>Password baru</span>
        <PasswordInput
          placeholder="Masukkan password baru"
          autoComplete="new-password"
          value={passwordForm.newPassword}
          onChange={(newValue) => updatePasswordForm({ newPassword: newValue })}
        />
      </label>

      <label className="form-field">
        <span>Ulangi password baru</span>
        <PasswordInput
          placeholder="Ketik ulang password baru"
          autoComplete="new-password"
          value={passwordForm.newPasswordConfirmation}
          onChange={(newValue) => updatePasswordForm({ newPasswordConfirmation: newValue })}
        />
      </label>

      <div>
        <button type="submit" className="button button-primary" disabled={isSubmitting}>
          {isSubmitting ? 'Menyimpan...' : 'Simpan password'}
        </button>
      </div>
    </form>
  )
}
