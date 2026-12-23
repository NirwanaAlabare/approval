import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { CheckIcon, ChevronLeftIcon, HandPressIcon, SearchIcon, SortIcon, XIcon } from '@/components/icons'

import { pluralize } from '../formatters'
import type { ApprovalAction, PaymentVoucherList } from '../types'
import {
  PaymentVoucherListCards,
  PaymentVoucherListCardsSkeleton,
  type PaymentVoucherListCardLayout,
} from './PaymentVoucherListCards'

const LONG_PRESS_HINT_STORAGE_KEY = 'approval-long-press-hint-dismissed'

export type QueueSortOrder = 'oldest-first' | 'newest-first'

/** Tombol Back ke halaman Modules. Dipakai juga saat pengguna tidak punya akses. */
export function BackToModulesLink() {
  return (
    <Link to="/" className="back-link">
      <span>
        <ChevronLeftIcon size={14} />
      </span>
      Back
    </Link>
  )
}

interface ApprovalQueueListProperties {
  /** Judul halaman dalam banner navy (kecil di HP). Elemen h1-nya ber-id "queue-page-title". */
  heading: ReactNode
  totalCount: number
  hasLoadedOnce: boolean
  isLoading: boolean
  errorMessage: string | null
  searchText: string
  onChangeSearchText: (newSearchText: string) => void
  sortOrder: QueueSortOrder
  onToggleSortOrder: () => void
  /** Jumlah PVL yang cocok dengan pencarian (semua halaman). */
  matchingCount: number
  /** PVL yang tampil: satu halaman (tablet, PC), atau yang sudah dimuat saat digulung (HP). */
  shownPaymentVoucherLists: PaymentVoucherList[]
  /** PVL yang dipilih, termasuk yang ada di halaman lain. */
  selectedPlNumbers: string[]
  allMatchingAreSelected: boolean
  /** true di tablet dan PC: kartu punya kotak centang; false di HP: memilih dengan tekan lama. */
  selectsWithCheckboxes: boolean
  cardLayout: PaymentVoucherListCardLayout
  onToggleSelection: (plNumber: string) => void
  onSelect: (plNumber: string) => void
  onSelectAllMatching: () => void
  onClearSelection: () => void
  onOpen: (paymentVoucherList: PaymentVoucherList) => void
  /** Bagian bawah daftar: tombol halaman (tablet, PC) atau keterangan saat digulung (HP). */
  listFooter: ReactNode
}

/**
 * Antrean approval PVL (seperti prototipe "Approval HP", di semua ukuran layar): tombol Back, judul,
 * pencarian dengan tombol urutkan, jumlah PVL, bar pilihan, lalu daftar kartu.
 * Di HP beberapa PVL dipilih dengan tekan lama; di tablet dan PC dengan kotak centang di kartu.
 */
export function ApprovalQueueList({
  heading,
  totalCount,
  hasLoadedOnce,
  isLoading,
  errorMessage,
  searchText,
  onChangeSearchText,
  sortOrder,
  onToggleSortOrder,
  matchingCount,
  shownPaymentVoucherLists,
  selectedPlNumbers,
  allMatchingAreSelected,
  selectsWithCheckboxes,
  cardLayout,
  onToggleSelection,
  onSelect,
  onSelectAllMatching,
  onClearSelection,
  onOpen,
  listFooter,
}: ApprovalQueueListProperties) {
  const [hintIsDismissed, setHintIsDismissed] = useState(
    () => localStorage.getItem(LONG_PRESS_HINT_STORAGE_KEY) === 'yes',
  )

  function dismissHint() {
    setHintIsDismissed(true)
    localStorage.setItem(LONG_PRESS_HINT_STORAGE_KEY, 'yes')
  }

  const trimmedSearchText = searchText.trim()
  const isSelecting = selectedPlNumbers.length > 0
  const sortLabel = sortOrder === 'oldest-first' ? 'Oldest first' : 'Newest first'

  return (
    <section className="queue-list" aria-labelledby="queue-page-title">
      <BackToModulesLink />
      {heading}

      <label className="search-box queue-search">
        <SearchIcon size={18} />
        <input
          type="search"
          placeholder="Search PVL or creator"
          aria-label="Search PVL number, description or creator"
          value={searchText}
          onChange={(event) => onChangeSearchText(event.target.value)}
        />
        <button
          type="button"
          className="queue-sort-button"
          onClick={onToggleSortOrder}
          aria-label={`Sort: ${sortLabel.toLowerCase()}. Click to change.`}
          title="Sort"
        >
          <SortIcon size={16} />
        </button>
      </label>

      {isSelecting ? (
        <div className="selection-strip" role="region" aria-label="Selection">
          <button type="button" className="selection-strip-clear" onClick={onClearSelection} aria-label="Clear selection">
            <XIcon size={14} />
          </button>
          <b>{selectedPlNumbers.length} selected</b>
          <button
            type="button"
            className="selection-strip-all"
            onClick={allMatchingAreSelected ? onClearSelection : onSelectAllMatching}
          >
            {allMatchingAreSelected ? 'Clear all' : `Select all (${matchingCount})`}
          </button>
        </div>
      ) : (
        <>
          <div className="queue-summary">
            <span>
              <b>{hasLoadedOnce ? totalCount : '–'}</b> {totalCount === 1 ? 'PVL' : 'PVLs'} waiting
            </span>
            {selectsWithCheckboxes && matchingCount > 0 && (
              <button type="button" className="queue-select-all" onClick={onSelectAllMatching}>
                Select all ({matchingCount})
              </button>
            )}
            <button type="button" className="queue-sort-label" onClick={onToggleSortOrder}>
              {sortLabel}
            </button>
          </div>

          {trimmedSearchText && (
            <div className="search-result-chip">
              <span>
                {pluralize(matchingCount, 'result')} for “{trimmedSearchText}”
              </span>
              <button type="button" onClick={() => onChangeSearchText('')}>
                Clear search
              </button>
            </div>
          )}

          {!selectsWithCheckboxes && !hintIsDismissed && totalCount > 0 && (
            <div className="long-press-hint">
              <HandPressIcon size={16} />
              Press and hold a card to select multiple
              <button type="button" onClick={dismissHint}>
                Got it
              </button>
            </div>
          )}
        </>
      )}

      {errorMessage && <p className="alert alert-error queue-list-alert">{errorMessage}</p>}

      {!hasLoadedOnce && isLoading ? (
        <PaymentVoucherListCardsSkeleton layout={cardLayout} />
      ) : totalCount === 0 ? (
        !errorMessage && (
          <div className="queue-empty">
            <span className="queue-empty-icon">
              <CheckIcon size={22} />
            </span>
            <b>All caught up</b>
            There are no Payment Voucher Lists waiting for approval.
          </div>
        )
      ) : matchingCount === 0 ? (
        <div className="queue-empty">
          <b>No results found</b>
          Nothing matches “{trimmedSearchText}”. Try a PVL number, creator, description or date.
        </div>
      ) : (
        <>
          <PaymentVoucherListCards
            paymentVoucherLists={shownPaymentVoucherLists}
            selectedPlNumbers={selectedPlNumbers}
            isSelecting={isSelecting}
            selectsWithCheckboxes={selectsWithCheckboxes}
            layout={cardLayout}
            onToggleSelection={onToggleSelection}
            onSelect={onSelect}
            onOpen={onOpen}
          />
          {listFooter}
        </>
      )}
    </section>
  )
}

interface SelectionActionBarProperties {
  selectedCount: number
  onChooseAction: (action: ApprovalAction) => void
}

/**
 * Bar di bawah layar selama ada PVL yang dipilih: jumlahnya, lalu tombol Cancel (merah) dan
 * Approve (hijau). Tombol hapus pilihan sengaja jauh di atas (×), supaya tidak tertukar dengan Cancel.
 */
export function SelectionActionBar({ selectedCount, onChooseAction }: SelectionActionBarProperties) {
  return (
    <div className="selection-action-bar" role="region" aria-label="Actions for selected PVLs">
      <div className="selection-action-bar-inner">
        <span className="selection-action-bar-count">
          <small>Selected</small>
          <b>{pluralize(selectedCount, 'PVL')}</b>
        </span>
        <button type="button" className="approval-action-button is-cancel" onClick={() => onChooseAction('cancel')}>
          Cancel
        </button>
        <button type="button" className="approval-action-button is-approve" onClick={() => onChooseAction('approve')}>
          Approve
        </button>
      </div>
    </div>
  )
}
