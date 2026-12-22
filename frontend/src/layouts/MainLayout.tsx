import { Link, NavLink, Outlet } from 'react-router'

import ndsLogo from '@/assets/nds-logo.png'

import { ProfileMenu } from './ProfileMenu'

/** Kerangka halaman untuk pengguna yang sudah login: navbar putih + isi halaman. */
export function MainLayout() {
  return (
    <div className="main-layout">
      <header className="navbar">
        <Link to="/" className="navbar-logo" title="Kembali ke beranda">
          <img src={ndsLogo} alt="Nirwana Digital Solution" />
        </Link>

        {/* Tambahkan menu modul baru di sini, misalnya Approval. */}
        <nav className="navbar-menu">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
        </nav>

        <span className="navbar-spacer" />

        <ProfileMenu />
      </header>

      <main className="main-content">
        <Outlet />
      </main>
    </div>
  )
}
