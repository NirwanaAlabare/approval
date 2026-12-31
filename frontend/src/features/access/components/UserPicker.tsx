import { useEffect, useState } from 'react'

import { ChevronRightIcon } from '@/components/icons'
import { getInitialsOfName } from '@/lib/getInitialsOfName'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchAccessUsers } from '../api/accessApi'
import { avatarColorOf } from '../avatarColors'
import type { AccessUser } from '../types'

/** Berapa user yang tampil sekaligus; ketik lebih banyak untuk mempersempit. */
const SHOWN_USERS = 8
/** Jeda setelah berhenti mengetik sebelum mencari, supaya tidak memanggil backend setiap huruf. */
const SEARCH_DELAY_MS = 300

/** Cari dan pilih satu user NDS (semua user, termasuk yang belum punya menu). */
export function UserPicker({ onPick }: { onPick: (user: AccessUser) => void }) {
  const [searchText, setSearchText] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [found, setFound] = useState<{ search: string; users: AccessUser[]; total: number } | null>(null)
  const [failed, setFailed] = useState<{ search: string; message: string } | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(searchText.trim()), SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    let componentIsStillOpen = true
    fetchAccessUsers({ search: appliedSearch, onlyWithMenus: false, page: 1, pageSize: SHOWN_USERS })
      .then((loaded) => {
        if (componentIsStillOpen) setFound({ search: appliedSearch, users: loaded.users, total: loaded.total })
      })
      .catch((error: unknown) => {
        if (componentIsStillOpen) setFailed({ search: appliedSearch, message: getReadableErrorMessage(error) })
      })
    return () => {
      componentIsStillOpen = false
    }
  }, [appliedSearch])

  const error = failed?.search === appliedSearch ? failed.message : null
  const isLoading = !error && found?.search !== appliedSearch

  return (
    <>
      {/* Kotak cari tetap di atas saat daftar user digulung. */}
      <div className="dialog-sticky-search">
        <label className="dialog-field">
          Find a user
          <input
            type="search"
            placeholder="Name or username"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            autoFocus
          />
        </label>
      </div>

      {error ? (
        <p className="alert alert-error">{error}</p>
      ) : !found ? (
        <ul className="user-picker-list" aria-busy="true">
          {[0, 1, 2, 3].map((index) => (
            <li key={index} className="user-picker-item is-skeleton" />
          ))}
        </ul>
      ) : found.users.length === 0 ? (
        <p className="user-picker-note">No user matches “{found.search}”.</p>
      ) : (
        <>
          <ul className={isLoading ? 'user-picker-list is-refreshing' : 'user-picker-list'} aria-busy={isLoading}>
            {found.users.map((user) => (
              <li key={user.id}>
                <button type="button" className="user-picker-item" onClick={() => onPick(user)}>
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
                  {user.menus.length > 0 && (
                    <span className="user-picker-tag">
                      {user.menus.length} {user.menus.length === 1 ? 'menu' : 'menus'}
                    </span>
                  )}
                  <ChevronRightIcon size={16} />
                </button>
              </li>
            ))}
          </ul>
          {found.total > found.users.length && (
            <p className="user-picker-note">
              Showing {found.users.length} of {found.total}. Type more of the name to find the user faster.
            </p>
          )}
        </>
      )}
    </>
  )
}
