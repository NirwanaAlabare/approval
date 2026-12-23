import { useEffect, useState } from 'react'

import ndsLogo from '@/assets/nds-logo.png'
import { LoginForm } from '@/features/auth'

const todayInEnglish = new Date()
  .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  .toUpperCase()

// Ditulis sendiri supaya sama di semua browser (beberapa browser menulis "Sept" untuk en-GB).
const SHORT_DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Wed, 23 Dec 2026 · 09:11" untuk pil di bagian atas halaman login versi HP. */
function formatClock(date: Date) {
  const time = [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':')
  return `${SHORT_DAY_NAMES[date.getDay()]}, ${date.getDate()} ${SHORT_MONTH_NAMES[date.getMonth()]} ${date.getFullYear()} · ${time}`
}

/** Jam yang ikut berjalan (diperbarui tiap 15 detik). */
function useCurrentTime() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  return now
}

export function LoginPage() {
  const now = useCurrentTime()

  return (
    <div className="login-page">
      <section className="login-art">
        <div className="login-status">
          <i />
          {todayInEnglish}
        </div>

        <img className="login-logo" src={ndsLogo} alt="Nirwana Digital Solution" />

        <div>
          <h1 className="login-headline">
            One system for <em>every business process.</em>
          </h1>
          <p className="login-tagline">
            Nirwana Digital Solution connects every department of PT Nirwana Alabare Garment in one application.
          </p>
        </div>
      </section>

      {/* Di HP bagian gambar di atas disembunyikan dan diganti logo kecil + pil tanggal (lihat index.css). */}
      <header className="login-phone-top">
        <img src={ndsLogo} alt="Nirwana Digital Solution" />
        <div className="login-phone-pill">
          <span>
            <i />
            NDS Approval
          </span>
          <span>{formatClock(now)}</span>
        </div>
      </header>

      <section className="login-side">
        <div className="login-box">
          <small className="login-kicker">/ LOGIN</small>
          <h2 className="login-title">Welcome back</h2>
          <p className="login-subtitle">Sign in with your NDS account.</p>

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
