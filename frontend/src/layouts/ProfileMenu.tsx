import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { ChevronRightIcon, LockIcon, LogOutIcon, SignatureIcon } from '@/components/icons'
import { useAuthentication } from '@/features/auth'
import { getInitialsOfName } from '@/lib/getInitialsOfName'

/** Avatar di pojok kanan atas. Kalau diklik, muncul menu Ganti Password, TTD digital, dan Keluar. */
export function ProfileMenu() {
  const { loggedInUser, logOut } = useAuthentication()
  const [menuIsOpen, setMenuIsOpen] = useState(false)
  const profileMenuElement = useRef<HTMLDivElement>(null)

  // Tutup menu kalau pengguna klik di luar menu atau menekan Escape.
  useEffect(() => {
    if (!menuIsOpen) return

    function closeWhenClickedOutside(event: MouseEvent) {
      const clickedInsideMenu = profileMenuElement.current?.contains(event.target as Node)
      if (!clickedInsideMenu) setMenuIsOpen(false)
    }

    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuIsOpen(false)
    }

    document.addEventListener('mousedown', closeWhenClickedOutside)
    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => {
      document.removeEventListener('mousedown', closeWhenClickedOutside)
      document.removeEventListener('keydown', closeWhenEscapeIsPressed)
    }
  }, [menuIsOpen])

  if (!loggedInUser) return null

  const initials = getInitialsOfName(loggedInUser.name)
  const accessTypeLabel = loggedInUser.accessType ?? 'User'

  return (
    <div ref={profileMenuElement} className={menuIsOpen ? 'profile-menu is-open' : 'profile-menu'}>
      <button
        type="button"
        className="profile-menu-button"
        aria-haspopup="menu"
        aria-expanded={menuIsOpen}
        onClick={() => setMenuIsOpen((wasOpen) => !wasOpen)}
      >
        <span className="avatar">{initials}</span>
        <span className="profile-menu-name">
          <b>{loggedInUser.name}</b>
          <small>{accessTypeLabel}</small>
        </span>
      </button>

      {menuIsOpen && (
        <div className="profile-menu-popup" role="menu">
          <div className="profile-menu-header">
            <span className="avatar avatar-large">{initials}</span>
            <div>
              <b>{loggedInUser.name}</b>
              <small>@{loggedInUser.username}</small>
            </div>
          </div>

          <Link
            to="/change-password"
            className="profile-menu-item"
            role="menuitem"
            onClick={() => setMenuIsOpen(false)}
          >
            <span className="profile-menu-icon">
              <LockIcon size={20} />
            </span>
            <span className="profile-menu-text">
              Change password
              <small>Update your sign-in password</small>
            </span>
            <ChevronRightIcon size={16} />
          </Link>

          <Link to="/signature" className="profile-menu-item" role="menuitem" onClick={() => setMenuIsOpen(false)}>
            <span className="profile-menu-icon">
              <SignatureIcon size={20} />
            </span>
            <span className="profile-menu-text">
              Digital signature
              <small>Draw your signature</small>
            </span>
            <ChevronRightIcon size={16} />
          </Link>

          <button type="button" className="profile-menu-item is-danger" role="menuitem" onClick={logOut}>
            <span className="profile-menu-icon">
              <LogOutIcon size={20} />
            </span>
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
