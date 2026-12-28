import { ChangePasswordForm } from '@/features/auth'

/** Isi halaman Change password; kartu, tombol Back, dan menu akunnya dari AccountLayout. */
export function ChangePasswordPage() {
  return (
    <>
      <h1 className="panel-title">Change Password</h1>
      <p className="panel-subtitle">
        Choose a password that is easy for you to remember but hard for others to guess. This password is also used to
        sign in to NDS.
      </p>

      <ChangePasswordForm />
    </>
  )
}
