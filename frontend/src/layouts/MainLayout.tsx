import { useCallback, useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'

import ndsLogo from '@/assets/nds-logo.png'
import { MenuIcon } from '@/components/icons'
import { useMyMenus } from '@/features/access'
import { useApprovalOverview } from '@/features/approval'
import { useAuthentication } from '@/features/auth'
import { listenToBrowserBack } from '@/lib/pageTransition'

import { ProfileMenu } from './ProfileMenu'
import { SideMenu } from './SideMenu'

/**
 * Kerangka halaman untuk pengguna yang sudah login, sama di HP, tablet, dan PC (seperti prototipe "Approval HP"):
 * navbar berisi tombol ☰ (membuka menu samping), logo, dan menu profil; di bawahnya isi halaman.
 */
export function MainLayout() {
  const [sideMenuIsOpen, setSideMenuIsOpen] = useState(false)
  const { pathname } = useLocation()
  // Dimuat ulang setiap pindah halaman, supaya angka di menu samping tidak ketinggalan.
  const approvalOverview = useApprovalOverview(pathname)
  const { loggedInUser } = useAuthentication()
  const myMenus = useMyMenus(loggedInUser?.id, pathname)

  const closeSideMenu = useCallback(() => setSideMenuIsOpen(false), [])

  // Tombol kembali browser/HP: halaman sebelumnya masuk dari kiri.
  useEffect(() => listenToBrowserBack(), [])

  return (
    <div className="main-layout">
      <header className="navbar">
        <button
          type="button"
          className="icon-button navbar-menu-button"
          aria-label="Open menu"
          aria-expanded={sideMenuIsOpen}
          onClick={() => setSideMenuIsOpen(true)}
        >
          <MenuIcon />
        </button>

        <Link to="/" className="navbar-logo" title="All modules">
          <img src={ndsLogo} alt="Nirwana Digital Solution" />
        </Link>

        <span className="spacer" />

        <ProfileMenu />
      </header>

      <SideMenu
        isOpen={sideMenuIsOpen}
        approvalOverview={approvalOverview}
        myMenus={myMenus}
        onClose={closeSideMenu}
      />

      <main className="main-content">
        <Outlet />
      </main>
    </div>
  )
}
