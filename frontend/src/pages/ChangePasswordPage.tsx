import { Link } from 'react-router'

import { ArrowLeftIcon } from '@/components/icons'
import { ChangePasswordForm } from '@/features/auth'

export function ChangePasswordPage() {
  return (
    <>
      <Link to="/" className="back-link">
        <span>
          <ArrowLeftIcon />
        </span>
        Back
      </Link>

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
