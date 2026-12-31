import { useRef, useState, type CSSProperties } from 'react'

import { CheckIcon, PlusIcon, SearchIcon, XIcon } from '@/components/icons'
import { getInitialsOfName } from '@/lib/getInitialsOfName'

import { avatarColorOf } from '../avatarColors'
import { useEscapeKey } from '../hooks/useEscapeKey'
import { groupMenus } from '../menuGroups'
import { lookOfGroup, lookOfMenu, lookStyle } from '../menuLooks'
import { MENU_USER_ROLE, type AccessUser, type AppMenu, type MenuLooks } from '../types'
import { UserPicker } from './UserPicker'

/** Keterangan kecil di bawah menu yang perlu penjelasan. */
const MENU_NOTES: Record<string, string> = {
  [MENU_USER_ROLE]: 'Can turn menus on or off for every user',
}

interface UserMenusDialogProperties {
  /** User yang diubah menunya; null = "Add user": pilih user dulu. */
  user: AccessUser | null
  menus: AppMenu[]
  looks?: MenuLooks
  /** User yang sedang login: diberi peringatan kalau mematikan User Role miliknya sendiri. */
  signedInUserId: number | undefined
  isSaving: boolean
  errorMessage: string | null
  onSave: (user: AccessUser, menus: string[]) => void
  onClose: () => void
}

/**
 * Kotak nyala/mati menu untuk satu user, per grup (Finance, Settings, ...), seperti Manage User Role di AP.
 * Kepala navy berisi user dan berapa menu yang menyala; lewat "Add user" kotak ini mulai dengan memilih user.
 * Menu bisa dicari, dan tiap grup punya saklar sendiri untuk menyalakan atau mematikan semua menunya sekaligus.
 */
export function UserMenusDialog({
  user: givenUser,
  menus,
  looks,
  signedInUserId,
  isSaving,
  errorMessage,
  onSave,
  onClose,
}: UserMenusDialogProperties) {
  const [user, setUser] = useState<AccessUser | null>(givenUser)
  const [chosenMenus, setChosenMenus] = useState<string[]>(givenUser?.menus ?? [])
  const [menuSearch, setMenuSearch] = useState('')
  const menuSearchInput = useRef<HTMLInputElement>(null)
  useEscapeKey(onClose, isSaving)

  const isAdding = givenUser === null

  function pickUser(pickedUser: AccessUser | null) {
    setUser(pickedUser)
    setChosenMenus(pickedUser?.menus ?? [])
    setMenuSearch('')
  }

  function toggleMenu(menuKey: string) {
    setChosenMenus((previous) =>
      previous.includes(menuKey) ? previous.filter((key) => key !== menuKey) : [...previous, menuKey],
    )
  }

  const searchWords = menuSearch.trim().toLowerCase()
  const shownMenus = searchWords
    ? menus.filter((menu) => `${menu.name} ${menu.group} ${menu.key}`.toLowerCase().includes(searchWords))
    : menus

  /** Nyalakan atau matikan banyak menu sekaligus ("All on", "All off", saklar grup). */
  function switchMenus(menuKeys: string[], turnOn: boolean) {
    setChosenMenus((previous) =>
      turnOn
        ? [...previous, ...menuKeys.filter((key) => !previous.includes(key))]
        : previous.filter((key) => !menuKeys.includes(key)),
    )
  }

  /** "All on" dan "All off" hanya mengubah menu yang sedang tampil (hasil cari). */
  function switchShownMenus(turnOn: boolean) {
    switchMenus(
      shownMenus.map((menu) => menu.key),
      turnOn,
    )
  }

  const closeButton = (
    <button type="button" className="user-menus-close" aria-label="Close" onClick={onClose} disabled={isSaving}>
      <XIcon size={16} />
    </button>
  )

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isSaving && onClose()}>
      <div
        className="dialog is-wide user-menus-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-menus-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        {!user ? (
          <>
            <header className="user-menus-head">
              <span className="user-menus-head-icon">
                <PlusIcon size={20} />
              </span>
              <div className="user-menus-head-text">
                <h2 id="user-menus-title">Add user</h2>
                <small>Find the NDS user you want to turn menus on for.</small>
              </div>
              {closeButton}
            </header>
            <div className="user-menus-body">
              <UserPicker onPick={pickUser} />
            </div>
            <div className="dialog-actions user-menus-foot">
              <button type="button" className="button" onClick={onClose}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <header className="user-menus-head">
              <span className="avatar avatar-large" style={{ background: avatarColorOf(user.username) }}>
                {getInitialsOfName(user.name) || '?'}
              </span>
              <div className="user-menus-head-text">
                <h2 id="user-menus-title">{user.name}</h2>
                <small>
                  @{user.username}
                  {user.department && ` · ${user.department}`}
                </small>
              </div>
              {isAdding ? (
                <button
                  type="button"
                  className="dialog-user-change"
                  onClick={() => pickUser(null)}
                  disabled={isSaving}
                >
                  Change user
                </button>
              ) : (
                closeButton
              )}
              <div className="user-menus-progress">
                <span className="menu-switch-count">
                  <b>{chosenMenus.length}</b> of {menus.length} {menus.length === 1 ? 'menu' : 'menus'} on
                </span>
                <span className="user-menus-progress-bar" aria-hidden="true">
                  <span
                    style={{ '--share': menus.length ? chosenMenus.length / menus.length : 0 } as CSSProperties}
                  />
                </span>
              </div>
            </header>

            <div className="user-menus-body">
              {/* Kotak cari tetap di atas saat daftar menu digulung. */}
              <div className="dialog-sticky-search">
                <label className="menu-switch-search">
                  <SearchIcon size={17} />
                  <input
                    ref={menuSearchInput}
                    type="search"
                    placeholder="Search menu or group"
                    aria-label="Search menu"
                    value={menuSearch}
                    onChange={(event) => setMenuSearch(event.target.value)}
                  />
                  {menuSearch && (
                    <button
                      type="button"
                      className="menu-switch-search-clear"
                      aria-label="Clear search"
                      onClick={() => {
                        setMenuSearch('')
                        menuSearchInput.current?.focus()
                      }}
                    >
                      <XIcon size={13} />
                    </button>
                  )}
                </label>
              </div>

              <div className="menu-switch-toolbar">
                <span>
                  {searchWords ? 'Only the menus found below change.' : 'Turn on the menus this user can open.'}
                </span>
                <button
                  type="button"
                  className="menu-switch-all-on"
                  onClick={() => switchShownMenus(true)}
                  disabled={isSaving}
                >
                  <CheckIcon size={14} />
                  All on
                </button>
                <button
                  type="button"
                  className="menu-switch-all-off"
                  onClick={() => switchShownMenus(false)}
                  disabled={isSaving}
                >
                  <XIcon size={14} />
                  All off
                </button>
              </div>

              {shownMenus.length === 0 ? (
                <p className="user-picker-note">No menu matches “{menuSearch.trim()}”.</p>
              ) : (
                <div className="menu-switch-list">
                  {groupMenus(shownMenus).map(({ group, menus: groupMenuList }) => {
                    const groupLook = lookOfGroup(looks, group)
                    const GroupIcon = groupLook.icon
                    const onInGroup = groupMenuList.filter((menu) => chosenMenus.includes(menu.key)).length
                    const allInGroupAreOn = onInGroup === groupMenuList.length
                    return (
                      <fieldset key={group} className="menu-switch-group" style={lookStyle(groupLook)}>
                        <legend>
                          <span className="menu-switch-group-icon">
                            <GroupIcon size={13} />
                          </span>
                          {group}
                          <small>
                            {onInGroup} of {groupMenuList.length} on
                          </small>
                          {/* Tombol teks: bilang langsung apa yang terjadi, supaya tidak tertukar dengan saklar menu. */}
                          <button
                            type="button"
                            className={allInGroupAreOn ? 'group-action is-turn-off' : 'group-action'}
                            aria-label={`${allInGroupAreOn ? 'Turn off' : 'Turn on'} all ${group} menus${searchWords ? ' found' : ''}`}
                            onClick={() =>
                              switchMenus(
                                groupMenuList.map((menu) => menu.key),
                                !allInGroupAreOn,
                              )
                            }
                            disabled={isSaving}
                          >
                            {allInGroupAreOn ? 'Turn all off' : 'Turn all on'}
                          </button>
                        </legend>
                        {groupMenuList.map((menu) => {
                          const isOn = chosenMenus.includes(menu.key)
                          const look = lookOfMenu(looks, menu.key)
                          const MenuIcon = look.icon
                          return (
                            <label
                              key={menu.key}
                              className={isOn ? 'switch-row is-on' : 'switch-row'}
                              style={lookStyle(look)}
                            >
                              <span className="switch-row-icon">
                                <MenuIcon size={18} />
                              </span>
                              <span className="switch-row-text">
                                {menu.name}
                                {MENU_NOTES[menu.key] && <small>{MENU_NOTES[menu.key]}</small>}
                              </span>
                              <input
                                type="checkbox"
                                role="switch"
                                checked={isOn}
                                onChange={() => toggleMenu(menu.key)}
                                disabled={isSaving}
                              />
                              <span className="switch" aria-hidden="true" />
                            </label>
                          )
                        })}
                      </fieldset>
                    )
                  })}
                </div>
              )}

              {user.id === signedInUserId &&
                user.menus.includes(MENU_USER_ROLE) &&
                !chosenMenus.includes(MENU_USER_ROLE) && (
                  <p className="alert alert-warning">You will lose access to this User Role page after saving.</p>
                )}
              {errorMessage && <p className="alert alert-error">{errorMessage}</p>}
            </div>

            <div className="dialog-actions user-menus-foot">
              <button type="button" className="button" onClick={onClose} disabled={isSaving}>
                Cancel
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() =>
                  onSave(
                    user,
                    menus.filter((menu) => chosenMenus.includes(menu.key)).map((menu) => menu.key),
                  )
                }
                disabled={isSaving || !hasMenuChange(user.menus, chosenMenus)}
              >
                {isSaving && <span className="spinner" />}
                {isSaving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function hasMenuChange(savedMenus: string[], chosenMenus: string[]): boolean {
  return savedMenus.length !== chosenMenus.length || chosenMenus.some((menu) => !savedMenus.includes(menu))
}
