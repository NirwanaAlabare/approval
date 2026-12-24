import { BackLink } from '@/components/BackLink'
import { ChangePasswordForm } from '@/features/auth'

export function ChangePasswordPage() {
  return (
    <>
      <BackLink to="/" />

      <section className="panel narrow-panel">
        <h1 className="panel-title">Change Password</h1>
        <p className="panel-subtitle">
          Choose a password that is easy for you to remember but hard for others to guess. This password is also used
          to sign in to NDS.
        </p>

        <ChangePasswordForm />
      </section>
    </>
  )
}
