import axios from 'axios'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'

import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FilterIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
  XIcon,
} from '@/components/icons'
import { getInitialsOfName } from '@/lib/getInitialsOfName'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchAccessUsers, saveUserMenus } from '../api/accessApi'
import { avatarColorOf } from '../avatarColors'
import { groupMenus } from '../menuGroups'
import { lookOfMenu, lookStyle } from '../menuLooks'
import { notifyMyMenusChanged } from '../myMenusEvents'
import type { AccessUser, AccessUserPage, AppMenu, MenuLooks } from '../types'
import { AccessPageHeading, NoAccessNotice } from './AccessPageHeading'
import { UserMenusDialog } from './UserMenusDialog'

const PAGE_TITLE_ID = 'user-role-title'
const PAGE_SIZE = 20
/** Jeda setelah berhenti mengetik sebelum mencari, supaya tidak memanggil backend setiap huruf. */
const SEARCH_DELAY_MS = 300
/** Menu yang tampil di kartu user; sisanya jadi "+N more". */
const SHOWN_MENU_CHIPS = 4

interface UserRoleManagerProperties {
  /** User yang sedang login, untuk peringatan kalau mematikan User Role miliknya sendiri. */
  signedInUserId: number | undefined
  /** Ikon dan warna menu dan grup, sama dengan halaman Modules. */
  looks?: MenuLooks
}

/**
 * Halaman User Role (pengganti module/AP/userrole.php): cari user dan saring per menu (daftar menu dari tabel
 * approval_menus, bisa puluhan), lalu kartu user yang punya menu. Klik kartu untuk menyalakan atau mematikan
 * menunya; "Add user" untuk memberi menu ke user lain.
 */
export function UserRoleManager({ signedInUserId, looks }: UserRoleManagerProperties) {
  const [searchText, setSearchText] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [menuFilter, setMenuFilter] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [reloadNumber, setReloadNumber] = useState(0)

  const [userPage, setUserPage] = useState<AccessUserPage | null>(null)
  const [finishedRequest, setFinishedRequest] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)

  /** undefined = kotak tertutup; null = "Add user". */
  const [editingUser, setEditingUser] = useState<AccessUser | null | undefined>(undefined)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)

  const request = `${appliedSearch}|${menuFilter}|${page}|${reloadNumber}`
  const isLoading = finishedRequest !== request

  // Mulai mencari setelah pengguna berhenti mengetik sebentar.
  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(searchText.trim()), SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    let componentIsStillOpen = true

    fetchAccessUsers({ search: appliedSearch, onlyWithMenus: true, menu: menuFilter, page, pageSize: PAGE_SIZE })
      .then((loaded) => {
        if (!componentIsStillOpen) return
        setUserPage(loaded)
        setLoadError(null)
        setUserHasNoAccess(false)
      })
      .catch((error: unknown) => {
        if (!componentIsStillOpen) return
        setUserHasNoAccess(axios.isAxiosError(error) && error.response?.status === 403)
        setLoadError(getReadableErrorMessage(error))
      })
      .finally(() => {
        if (componentIsStillOpen) setFinishedRequest(request)
      })

    return () => {
      componentIsStillOpen = false
    }
  }, [appliedSearch, menuFilter, page, reloadNumber, request])

  const closeDialog = useCallback(() => {
    setEditingUser(undefined)
    setSaveError(null)
  }, [])

  function changeSearch(newSearchText: string) {
    setSearchText(newSearchText)
    setPage(1)
  }

  function changeMenuFilter(menuKey: string | null) {
    setMenuFilter(menuKey)
    setPage(1)
  }

  function openDialog(user: AccessUser | null) {
    setNotice(null)
    setSaveError(null)
    setEditingUser(user)
  }

  function saveMenusOf(user: AccessUser, menus: string[]) {
    setIsSaving(true)
    setSaveError(null)
    saveUserMenus(user.id, menus)
      .then((savedUser) => {
        setUserPage(
          (previous) =>
            previous && {
              ...previous,
              users: previous.users.map((candidate) => (candidate.id === savedUser.id ? savedUser : candidate)),
            },
        )
        setEditingUser(undefined)
        setNotice(
          savedUser.menus.length === 0
            ? `${savedUser.name} no longer has any menu.`
            : `Menus of ${savedUser.name} saved.`,
        )
        // User baru muncul di daftar, user tanpa menu hilang; jumlah per menu dan menu pengguna sendiri berubah.
        setReloadNumber((number) => number + 1)
        notifyMyMenusChanged()
      })
      .catch((error: unknown) => setSaveError(getReadableErrorMessage(error)))
      .finally(() => setIsSaving(false))
  }

  const menus = userPage?.menus ?? []
  const filterMenu = menus.find((menu) => menu.key === menuFilter)
  const total = userPage?.total ?? 0
  const firstShown = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const lastShown = Math.min(page * PAGE_SIZE, total)
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <section className="access-page" aria-labelledby={PAGE_TITLE_ID}>
      <AccessPageHeading
        titleId={PAGE_TITLE_ID}
        title="User Role"
        description="Turn menus on or off for each NDS user. Users only see the menus that are on for them."
        icon={ShieldCheckIcon}
        chips={
          userPage && (
            <>
              <span className="hero-chip">
                <b>{userPage.usersWithAccess}</b> {userPage.usersWithAccess === 1 ? 'user' : 'users'} with access
              </span>
              <span className="hero-chip">
                <b>{menus.length}</b> {menus.length === 1 ? 'menu' : 'menus'}
              </span>
            </>
          )
        }
      />

      {userHasNoAccess ? (
        <NoAccessNotice menuName="User Role" icon={ShieldCheckIcon} />
      ) : (
        <>
          <div className="access-filters">
            <label className="search-box module-search">
              <span className="module-search-icon">
                <SearchIcon size={18} />
              </span>
              <input
                ref={searchInput}
                type="search"
                placeholder="Search name or username"
                aria-label="Search user"
                value={searchText}
                onChange={(event) => changeSearch(event.target.value)}
              />
              {searchText && (
                <button
                  type="button"
                  className="module-search-clear"
                  aria-label="Clear search"
                  onClick={() => {
                    changeSearch('')
                    searchInput.current?.focus()
                  }}
                >
                  <XIcon size={14} />
                </button>
              )}
            </label>
            <MenuFilter
              menus={menus}
              userCounts={userPage?.menuUserCounts ?? {}}
              chosenKey={menuFilter}
              looks={looks}
              onChange={changeMenuFilter}
            />
          </div>

          <div className="access-toolbar">
            <span className="access-count">
              {userPage && (total === 0 ? 'No users' : `${firstShown}–${lastShown} of ${total}`)}
            </span>
            <button
              type="button"
              className="button button-primary access-add-button"
              onClick={() => openDialog(null)}
              disabled={!userPage}
            >
              <PlusIcon size={18} />
              Add user
            </button>
          </div>

          {notice && (
            <p className="alert alert-success access-alert" role="status">
              {notice}
              <button type="button" className="alert-dismiss" aria-label="Dismiss" onClick={() => setNotice(null)}>
                <XIcon size={14} />
              </button>
            </p>
          )}

          {loadError && !isLoading ? (
            <div className="alert alert-error access-alert">
              {loadError}
              <button type="button" className="alert-retry" onClick={() => setReloadNumber((number) => number + 1)}>
                Try again
              </button>
            </div>
          ) : !userPage ? (
            <ul className="user-card-grid" aria-busy="true">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <li key={index} className="user-card is-skeleton" />
              ))}
            </ul>
          ) : userPage.users.length === 0 ? (
            <p className="module-empty">
              <b>{appliedSearch || filterMenu ? 'No users found' : 'Nobody has a menu yet'}</b>
              {appliedSearch
                ? `No user with access matches “${appliedSearch}”. Use Add user to give someone new their menus.`
                : filterMenu
                  ? `Nobody has ${filterMenu.name} yet. Use Add user to turn it on for someone.`
                  : 'Use Add user to turn menus on for the first user.'}
            </p>
          ) : (
            <ul className={isLoading ? 'user-card-grid is-refreshing' : 'user-card-grid'} aria-busy={isLoading}>
              {userPage.users.map((user) => (
                <li key={user.id}>
                  <UserCard user={user} menus={menus} looks={looks} onOpen={() => openDialog(user)} />
                </li>
              ))}
            </ul>
          )}

          {userPage && pageCount > 1 && (
            <nav className="access-pager" aria-label="Pages">
              <button
                type="button"
                className="icon-button"
                aria-label="Previous page"
                onClick={() => setPage((current) => current - 1)}
                disabled={page <= 1 || isLoading}
              >
                <ChevronLeftIcon size={18} />
              </button>
              <span>
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label="Next page"
                onClick={() => setPage((current) => current + 1)}
                disabled={page >= pageCount || isLoading}
              >
                <ChevronRightIcon size={18} />
              </button>
            </nav>
          )}
        </>
      )}

      {editingUser !== undefined && userPage && (
        <UserMenusDialog
          user={editingUser}
          menus={menus}
          looks={looks}
          signedInUserId={signedInUserId}
          isSaving={isSaving}
          errorMessage={saveError}
          onSave={saveMenusOf}
          onClose={closeDialog}
        />
      )}
    </section>
  )
}

/**
 * Saringan "hanya user dengan menu ini": daftar pilihan bawaan perangkat, dikelompokkan per grup dengan jumlah
 * user tiap menu, jadi tetap ringkas walau menunya puluhan. Saat menu dipilih, ikon dan warnanya ikut menu itu
 * dan tombol × kembali ke semua menu.
 */
function MenuFilter({
  menus,
  userCounts,
  chosenKey,
  looks,
  onChange,
}: {
  menus: AppMenu[]
  userCounts: Record<string, number>
  chosenKey: string | null
  looks: MenuLooks | undefined
  onChange: (menuKey: string | null) => void
}) {
  const chosen = menus.find((menu) => menu.key === chosenKey)
  const look = chosen && lookOfMenu(looks, chosen.key)
  const Icon = look?.icon ?? FilterIcon

  return (
    <div className={chosen ? 'menu-filter is-chosen' : 'menu-filter'} style={look && lookStyle(look)}>
      <span className="menu-filter-icon">
        <Icon size={18} />
      </span>
      <select
        aria-label="Show users of one menu"
        value={chosenKey ?? ''}
        disabled={menus.length === 0}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">All menus</option>
        {groupMenus(menus).map((group) => (
          <optgroup key={group.group} label={group.group}>
            {group.menus.map((menu) => {
              const userCount = userCounts[menu.key] ?? 0
              return (
                <option key={menu.key} value={menu.key}>
                  {menu.name} · {userCount} {userCount === 1 ? 'user' : 'users'}
                </option>
              )
            })}
          </optgroup>
        ))}
      </select>
      {chosen ? (
        <button type="button" className="menu-filter-clear" aria-label="Show all menus" onClick={() => onChange(null)}>
          <XIcon size={14} />
        </button>
      ) : (
        <span className="menu-filter-chevron">
          <ChevronDownIcon size={16} />
        </span>
      )}
    </div>
  )
}

/** Kartu satu user: avatar, nama, lingkaran "menyala dari semua menu", dan menu-menunya berwarna grup. */
function UserCard({
  user,
  menus,
  looks,
  onOpen,
}: {
  user: AccessUser
  menus: AppMenu[]
  looks: MenuLooks | undefined
  onOpen: () => void
}) {
  const menuName = (key: string) => menus.find((menu) => menu.key === key)?.name ?? key
  const share = menus.length === 0 ? 0 : user.menus.length / menus.length

  return (
    <button type="button" className="user-card" onClick={onOpen}>
      <span className="user-card-head">
        <span className="avatar" style={{ background: avatarColorOf(user.username) }}>
          {getInitialsOfName(user.name) || '?'}
        </span>
        <span className="access-user-name">
          <b>{user.name}</b>
          <small>
            @{user.username}
            {user.department && ` · ${user.department}`}
          </small>
        </span>
        <span
          className="menu-ring"
          style={{ '--share': share } as CSSProperties}
          aria-label={`${user.menus.length} of ${menus.length} menus on`}
        >
          <span>
            <b>{user.menus.length}</b>/{menus.length}
          </span>
        </span>
      </span>
      <span className="user-card-menus">
        {user.menus.slice(0, SHOWN_MENU_CHIPS).map((menuKey) => {
          const look = lookOfMenu(looks, menuKey)
          const Icon = look.icon
          return (
            <span key={menuKey} className="menu-chip" style={lookStyle(look)}>
              <Icon size={13} />
              {menuName(menuKey)}
            </span>
          )
        })}
        {user.menus.length > SHOWN_MENU_CHIPS && (
          <span className="menu-chip is-more">+{user.menus.length - SHOWN_MENU_CHIPS} more</span>
        )}
      </span>
      <span className="user-card-manage">
        Manage menus
        <ChevronRightIcon size={15} />
      </span>
    </button>
  )
}
