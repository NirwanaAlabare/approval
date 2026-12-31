import { useRef, useState, type ReactNode } from 'react'

import { BackLink, StickyBackLink } from '@/components/BackLink'
import { CheckIcon, HandPressIcon, SearchIcon, SortIcon, XIcon } from '@/components/icons'
import { pluralize } from '@/features/approval'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

import type { PurchasingApprovalDefinition } from '../purchasingApprovals'
import type { FtrDocument, PurchasingAction } from '../types'
import { FtrQueueRows, FtrQueueRowsSkeleton, type FtrRowLayout } from './FtrQueueRows'

/** Sama dengan antrean Finance, jadi petunjuk "tekan lama" cukup ditutup sekali untuk semua antrean. */
const LONG_PRESS_HINT_STORAGE_KEY = 'approval-long-press-hint-dismissed'

export type FtrSortOrder = 'oldest-first' | 'newest-first'

interface FtrQueueListProperties {
  approval: PurchasingApprovalDefinition
  /** Tujuan tombol Back (halaman grup Purchasing). */
  backPath: string
  /** Judul halaman dalam banner navy. Elemen h1-nya ber-id "queue-page-title". */
  heading: ReactNode
  totalCount: number
  hasLoadedOnce: boolean
  isLoading: boolean
  errorMessage: string | null
  searchText: string
  onChangeSearchText: (newSearchText: string) => void
  sortOrder: FtrSortOrder
  onToggleSortOrder: () => void
  /** Jumlah FTR yang cocok dengan pencarian (semua halaman). */
  matchingCount: number
  /** FTR yang tampil: satu halaman (tablet, PC), atau yang sudah dimuat saat digulung (HP). */
  shownFtrs: FtrDocument[]
  selectedNumbers: string[]
  allMatchingAreSelected: boolean
  selectsWithCheckboxes: boolean
  rowLayout: FtrRowLayout
  onToggleSelection: (number: string) => void
  onSelect: (number: string) => void
  onSelectAllMatching: () => void
  onClearSelection: () => void
  onOpen: (ftr: FtrDocument) => void
  /** Bagian bawah daftar: tombol halaman (tablet, PC) atau keterangan saat digulung (HP). */
  listFooter: ReactNode
}

/**
 * Antrean FTR, sama dengan antrean Finance: tombol Back, judul, pencarian dengan tombol urutkan, jumlah FTR, bar
 * pilihan, lalu daftar. Di HP beberapa FTR dipilih dengan tekan lama; di tablet dan PC dengan kotak centang.
 */
export function FtrQueueList({
  approval,
  backPath,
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
  shownFtrs,
  selectedNumbers,
  allMatchingAreSelected,
  selectsWithCheckboxes,
  rowLayout,
  onToggleSelection,
  onSelect,
  onSelectAllMatching,
  onClearSelection,
  onOpen,
  listFooter,
}: FtrQueueListProperties) {
  const searchBar = useRef<HTMLDivElement>(null)
  useStuckClass(searchBar)
  // Mengetik di kotak cari saat bar menempel: bar tetap menempel, banner navy tidak muncul lagi.
  useKeepStuckWhenChanged(searchBar, searchText)
  const [hintIsDismissed, setHintIsDismissed] = useState(
    () => localStorage.getItem(LONG_PRESS_HINT_STORAGE_KEY) === 'yes',
  )

  function dismissHint() {
    setHintIsDismissed(true)
    localStorage.setItem(LONG_PRESS_HINT_STORAGE_KEY, 'yes')
  }

  const trimmedSearchText = searchText.trim()
  const isSelecting = selectedNumbers.length > 0
  const sortLabel = sortOrder === 'oldest-first' ? 'Oldest first' : 'Newest first'

  return (
    <section className="queue-list" aria-labelledby="queue-page-title">
      <BackLink to={backPath} />
      {heading}

      {/* Kotak cari menempel di bawah navbar saat daftar digulung; saat menempel, tombol Back kecil muncul di kirinya. */}
      <div ref={searchBar} className="queue-search-bar">
        <StickyBackLink to={backPath} />
        <label className="search-box queue-search">
          <SearchIcon size={18} />
          <input
            type="search"
            placeholder="Search FTR, supplier or PO"
            aria-label={`Search ${approval.documentName} number, supplier, PO number or creator`}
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
      </div>

      {isSelecting ? (
        <div className="selection-strip" role="region" aria-label="Selection">
          <button
            type="button"
            className="selection-strip-clear"
            onClick={onClearSelection}
            aria-label="Clear selection"
          >
            <XIcon size={14} />
          </button>
          <b>{selectedNumbers.length} selected</b>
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
              <b>{hasLoadedOnce ? totalCount : '–'}</b>{' '}
              {totalCount === 1 ? approval.documentName : `${approval.documentName}s`} waiting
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
        <FtrQueueRowsSkeleton approval={approval} layout={rowLayout} />
      ) : totalCount === 0 ? (
        !errorMessage && (
          <div className="queue-empty">
            <span className="queue-empty-icon">
              <CheckIcon size={22} />
            </span>
            <b>All caught up</b>
            There are no {approval.documentName}s waiting for approval.
          </div>
        )
      ) : matchingCount === 0 ? (
        <div className="queue-empty">
          <b>No results found</b>
          Nothing matches “{trimmedSearchText}”. Try an FTR number, supplier, PO number, creator or date.
        </div>
      ) : (
        <>
          <FtrQueueRows
            approval={approval}
            ftrs={shownFtrs}
            selectedNumbers={selectedNumbers}
            isSelecting={isSelecting}
            selectsWithCheckboxes={selectsWithCheckboxes}
            layout={rowLayout}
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

/**
 * Bar di bawah layar selama ada FTR yang dipilih: jumlahnya, lalu tombol Cancel (merah) dan Approve (hijau),
 * sama dengan antrean Finance.
 */
export function FtrSelectionActionBar({
  approval,
  selectedCount,
  onChooseAction,
}: {
  approval: PurchasingApprovalDefinition
  selectedCount: number
  onChooseAction: (action: PurchasingAction) => void
}) {
  return (
    <div className="selection-action-bar" role="region" aria-label={`Actions for selected ${approval.documentName}s`}>
      <div className="selection-action-bar-inner">
        <span className="selection-action-bar-count">
          <small>Selected</small>
          <b>{pluralize(selectedCount, approval.documentName)}</b>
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
