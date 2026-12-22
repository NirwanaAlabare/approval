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
        Kembali
      </Link>

      <section className="panel narrow-panel">
        <h1 className="panel-title">Ganti Password</h1>
        <p className="panel-subtitle">
          Pakai password yang mudah kamu ingat tapi sulit ditebak orang lain. Password ini juga dipakai untuk login ke
          NDS.
        </p>

        <ChangePasswordForm />
      </section>
    </>
  )
}
