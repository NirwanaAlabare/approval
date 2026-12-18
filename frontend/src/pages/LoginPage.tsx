import ndsLogo from '@/assets/nds-logo.png'
import { LoginForm } from '@/features/auth'

const todayInIndonesian = new Date()
  .toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  .toUpperCase()

export function LoginPage() {
  return (
    <div className="login-page">
      <section className="login-art">
        <div className="login-status">
          <i />
          {todayInIndonesian}
        </div>

        <img className="login-logo" src={ndsLogo} alt="Nirwana Digital Solution" />

        <div>
          <h1 className="login-headline">
            Satu sistem untuk <em>semua proses bisnis.</em>
          </h1>
          <p className="login-tagline">
            Nirwana Digital Solution menghubungkan setiap departemen PT Nirwana Alabare Garment dalam satu aplikasi.
          </p>
        </div>
      </section>

      <section className="login-side">
        <div className="login-box">
          <small className="login-kicker">/ LOGIN</small>
          <h2 className="login-title">Selamat datang</h2>
          <p className="login-subtitle">Masuk dengan akun NDS kamu.</p>

          <LoginForm />

          <div className="login-footer">
            <span>© {new Date().getFullYear()} PT Nirwana Alabare Garment</span>
            <span>Nirwana Digital Solution</span>
          </div>
        </div>
      </section>
    </div>
  )
}
