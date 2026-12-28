import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router'

import ndsLogo from '@/assets/nds-logo.png'
import { ChevronDownIcon, HomeIcon, LogOutIcon, XIcon } from '@/components/icons'
import type { ApprovalOverview } from '@/features/approval'
import { useAuthentication } from '@/features/auth'
import { getInitialsOfName } from '@/lib/getInitialsOfName'

import { MODULE_GROUPS, approvalQueueOverviewOf, sectionIsAccessible, type ModuleSection } from './moduleGroups'

interface SideMenuProperties {
  isOpen: boolean
  /** Ringkasan antrean approval: angka di samping menu, dan menu mana yang boleh dibuka. null = belum dimuat. */
  approvalOverview: ApprovalOverview | null
  /** Menu yang dinyalakan untuk pengguna (User Role), untuk menu bukan antrean (Settings). null = belum dimuat. */
  myMenus: string[] | null
  onClose: () => void
}

/**
 * Menu samping (dibuka lewat tombol ☰ di kiri atas, di semua ukuran layar): data pengguna, "All Modules",
 * grup modul yang bisa dibuka-tutup beserta jumlah dokumen yang menunggu, dan tombol keluar.
 * Menu yang tidak boleh dibuka pengguna (menurut role-nya) tidak ditampilkan.
 * Selalu ada di halaman supaya bisa bergeser masuk/keluar; saat tertutup tidak bisa difokus (inert).
 */
export function SideMenu({ isOpen, approvalOverview, myMenus, onClose }: SideMenuProperties) {
  const { loggedInUser, logOut } = useAuthentication()
  const [expandedGroupIds, setExpandedGroupIds] = useState(() => MODULE_GROUPS.map((group) => group.id))
  const closeButtonElement = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!isOpen) return

    closeButtonElement.current?.focus()

    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    // Halaman di belakang menu tidak ikut menggulung selama menu terbuka.
    const previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => {
      document.body.style.overflow = previousBodyOverflow
      document.removeEventListener('keydown', closeWhenEscapeIsPressed)
    }
  }, [isOpen, onClose])

  function toggleGroup(groupId: string) {
    setExpandedGroupIds((previous) =>
      previous.includes(groupId) ? previous.filter((id) => id !== groupId) : [...previous, groupId],
    )
  }

  function countFor(section: ModuleSection) {
    return approvalQueueOverviewOf(section, approvalOverview)?.waitingCount ?? 0
  }

  const visibleGroups = MODULE_GROUPS.map((group) => ({
    ...group,
    sections: group.sections.filter((section) =>
      sectionIsAccessible(section, approvalOverview, myMenus),
    ),
  })).filter((group) => group.sections.length > 0)
  const totalCount = visibleGroups.flatMap((group) => group.sections).reduce((sum, section) => sum + countFor(section), 0)

  return (
    <>
      <div className={isOpen ? 'side-menu-overlay is-open' : 'side-menu-overlay'} onClick={onClose} aria-hidden="true" />

      <aside
        className={isOpen ? 'side-menu is-open' : 'side-menu'}
        role="dialog"
        aria-modal="true"
        aria-label="Main menu"
        inert={!isOpen}
      >
        <div className="side-menu-top">
          <img src={ndsLogo} alt="Nirwana Digital Solution" />
          <button
            ref={closeButtonElement}
            type="button"
            className="side-menu-close"
            onClick={onClose}
            aria-label="Close menu"
          >
            <XIcon size={20} />
          </button>
        </div>

        {loggedInUser && (
          <div className="side-menu-user">
            <span className="avatar avatar-large">{getInitialsOfName(loggedInUser.name)}</span>
            <div>
              <b>{loggedInUser.name}</b>
              <small>{loggedInUser.accessType ?? 'User'}</small>
            </div>
          </div>
        )}

        <NavLink to="/" end className="side-menu-home" onClick={onClose}>
          <span className="side-menu-home-icon">
            <HomeIcon size={20} />
          </span>
          <b>All Modules</b>
          <span className="side-menu-home-count">{totalCount}</span>
        </NavLink>

        <div className="side-menu-label">MODULES</div>

        {visibleGroups.map((group) => {
          const { icon: GroupIcon } = group
          const isExpanded = expandedGroupIds.includes(group.id)
          const groupCount = group.sections.reduce((sum, section) => sum + countFor(section), 0)
          const sectionListId = `side-menu-group-${group.id}`

          return (
            <div key={group.id} className={isExpanded ? 'side-menu-group is-expanded' : 'side-menu-group'}>
              <button
                type="button"
                className="side-menu-group-button"
                aria-expanded={isExpanded}
                aria-controls={sectionListId}
                onClick={() => toggleGroup(group.id)}
              >
                <span className="side-menu-group-icon">
                  <GroupIcon size={20} />
                </span>
                <b>{group.name}</b>
                {groupCount > 0 && <span className="side-menu-count">{groupCount}</span>}
                <span className="side-menu-chevron">
                  <ChevronDownIcon size={16} />
                </span>
              </button>

              <div id={sectionListId} className="side-menu-sections" inert={!isExpanded}>
                <div>
                  {group.sections.map((section) => (
                    <NavLink key={section.path} to={section.path} className="side-menu-section" onClick={onClose}>
                      {section.label}
                      {countFor(section) > 0 && <span className="side-menu-count">{countFor(section)}</span>}
                    </NavLink>
                  ))}
                </div>
              </div>
            </div>
          )
        })}

        <button type="button" className="side-menu-sign-out" onClick={logOut}>
          <LogOutIcon size={20} />
          Sign out
        </button>
      </aside>
    </>
  )
}
