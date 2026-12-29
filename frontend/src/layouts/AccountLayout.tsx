import { NavLink, Outlet } from 'react-router'

import { BackLink } from '@/components/BackLink'
import { LockIcon, SignatureIcon } from '@/components/icons'
import { useAuthentication } from '@/features/auth'
import { getInitialsOfName } from '@/lib/getInitialsOfName'

const ACCOUNT_PAGES = [
  { path: '/change-password', label: 'Change password', note: 'Update your sign-in password', Icon: LockIcon },
  { path: '/signature', label: 'Digital signature', note: 'Draw your signature', Icon: SignatureIcon },
]

/**
 * Kerangka halaman akun (Change password dan Digital signature). Di PC dan tablet: satu kartu di tengah layar, kiri
 * panel navy berisi nama pengguna dan menu halaman akun, kanan isi halamannya. Di HP panel navy disembunyikan
 * (menu akun sudah ada di menu profil), jadi tampil sebagai kartu biasa.
 */
export function AccountLayout() {
  const { loggedInUser } = useAuthentication()

  return (
    <div className="account-page">
      <BackLink to="/" />

      <div className="account-card">
        <aside className="account-aside">
          <span className="hero-kicker">My account</span>

          {loggedInUser && (
            <div className="account-identity">
              <span className="avatar avatar-large">{getInitialsOfName(loggedInUser.name)}</span>
              <div>
                <b>{loggedInUser.name}</b>
                <small>@{loggedInUser.username}</small>
              </div>
            </div>
          )}

          <nav className="account-nav" aria-label="Account">
            {ACCOUNT_PAGES.map(({ path, label, note, Icon }) => (
              // replace: pindah antar halaman akun seperti pindah tab, tombol kembali tidak bolak-balik di sini.
              <NavLink key={path} to={path} replace className="account-nav-item">
                <span className="account-nav-icon">
                  <Icon size={20} />
                </span>
                <span className="account-nav-text">
                  {label}
                  <small>{note}</small>
                </span>
              </NavLink>
            ))}
          </nav>
        </aside>

        <section className="account-main">
          <Outlet />
        </section>
      </div>
    </div>
  )
}
