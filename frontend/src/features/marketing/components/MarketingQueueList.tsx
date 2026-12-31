import { useRef, useState, type ReactNode } from 'react'

import { BackLink, StickyBackLink } from '@/components/BackLink'
import { CheckIcon, HandPressIcon, SearchIcon, SortIcon, UnlockIcon, XIcon } from '@/components/icons'
import { pluralize, SegmentedTabs } from '@/features/approval'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

import { MARKETING_STATUS_LABELS, MARKETING_STATUS_TABS, type MarketingApprovalDefinition } from '../marketingApprovals'
import type { MarketingAction, MarketingDocument, MarketingSortOrder, MarketingStatus } from '../types'
import { MarketingDocumentRows, MarketingDocumentRowsSkeleton, type MarketingRowLayout } from './MarketingDocumentRows'

/** "5 Costings awaiting approval", "2 BOMs returned to staff", ... */
const STATUS_SUMMARY_WORDS: Record<MarketingStatus, string> = {
  awaiting: 'awaiting approval',
  return: 'returned to staff',
  cancel: 'cancelled',
  approved: 'approved',
  unlocked: 'unlocked',
}

/** Sama dengan antrean Finance: petunjuk tekan lama cukup ditutup sekali untuk semua antrean. */
const LONG_PRESS_HINT_STORAGE_KEY = 'approval-long-press-hint-dismissed'

interface MarketingQueueListProperties {
  approval: MarketingApprovalDefinition
  backPath: string
  /** Judul halaman dalam banner navy. Elemen h1-nya ber-id "queue-page-title". */
  heading: ReactNode
  status: MarketingStatus
  onChangeStatus: (status: MarketingStatus) => void
  /** Jumlah dokumen per status yang cocok dengan pencarian (angka di tab); null sebelum dimuat. */
  statusCounts: Record<MarketingStatus, number> | null
  /** Jumlah dokumen status ini (menu unlock: semua request unlock) tanpa pencarian. */
  totalCount: number
  /** true kalau dokumen di daftar ini bisa dipilih untuk aksi (Awaiting Approval, atau menu unlock). */
  canSelect: boolean
  /** Jumlah dokumen status ini yang cocok dengan pencarian (semua halaman). */
  matchingCount: number
  /** false selama data tab ini belum pernah datang (kerangka yang tampil). */
  hasLoadedStatus: boolean
  errorMessage: string | null
  searchText: string
  onChangeSearchText: (searchText: string) => void
  sortOrder: MarketingSortOrder
  onToggleSortOrder: () => void
  shownDocuments: MarketingDocument[]
  selectedIds: number[]
  allMatchingAreSelected: boolean
  isSelectingAll: boolean
  selectsWithCheckboxes: boolean
  rowLayout: MarketingRowLayout
  onToggleSelection: (document: MarketingDocument) => void
  onSelect: (document: MarketingDocument) => void
  onSelectAllMatching: () => void
  onClearSelection: () => void
  onOpen: (document: MarketingDocument) => void
  /** Bagian bawah daftar: tombol halaman (tablet, PC) atau keterangan saat digulung (HP). */
  listFooter: ReactNode
}

/**
 * Antrean Costing / BOM dengan tampilan antrean Finance: tombol Back, judul, tab status NDS (tidak ada di menu
 * unlock), kotak cari yang menempel di bawah navbar dengan tombol urutkan, jumlah dokumen, bar pilihan, lalu daftar.
 */
export function MarketingQueueList({
  approval,
  backPath,
  heading,
  status,
  onChangeStatus,
  statusCounts,
  totalCount,
  canSelect,
  matchingCount,
  hasLoadedStatus,
  errorMessage,
  searchText,
  onChangeSearchText,
  sortOrder,
  onToggleSortOrder,
  shownDocuments,
  selectedIds,
  allMatchingAreSelected,
  isSelectingAll,
  selectsWithCheckboxes,
  rowLayout,
  onToggleSelection,
  onSelect,
  onSelectAllMatching,
  onClearSelection,
  onOpen,
  listFooter,
}: MarketingQueueListProperties) {
  const searchBar = useRef<HTMLDivElement>(null)
  useStuckClass(searchBar)
  // Pindah tab status atau mengetik di kotak cari saat bar menempel: bar tetap menempel, banner navy tidak muncul lagi.
  useKeepStuckWhenChanged(searchBar, status)
  useKeepStuckWhenChanged(searchBar, searchText)
  const [hintIsDismissed, setHintIsDismissed] = useState(
    () => localStorage.getItem(LONG_PRESS_HINT_STORAGE_KEY) === 'yes',
  )

  function dismissHint() {
    setHintIsDismissed(true)
    localStorage.setItem(LONG_PRESS_HINT_STORAGE_KEY, 'yes')
  }

  const trimmedSearchText = searchText.trim()
  const isSelecting = selectedIds.length > 0
  const sortLabel = sortOrder === 'oldest-first' ? 'Oldest first' : 'Newest first'
  const documentNames = (count: number) => (count === 1 ? approval.documentName : `${approval.documentName}s`)
  const statusWords = approval.isUnlock ? 'waiting to be unlocked' : STATUS_SUMMARY_WORDS[status]
  const listName = approval.isUnlock ? 'the unlock requests' : MARKETING_STATUS_LABELS[status]

  return (
    <section className="queue-list" aria-labelledby="queue-page-title">
      <BackLink to={backPath} />
      {heading}

      {/* Tab status dan kotak cari menempel di bawah navbar saat daftar digulung, jadi tidak perlu kembali ke atas
          untuk pindah status atau mencari. Lima tab status selalu terlihat dalam satu baris (angka besar, nama di
          bawahnya). Saat menempel, tombol Back kecil muncul di kiri kotak cari (tombol Back di atas sudah tergulung). */}
      <div ref={searchBar} className={approval.isUnlock ? 'queue-search-bar' : 'queue-search-bar has-status-tabs'}>
        {!approval.isUnlock && (
          <div className="mkt-status-tabs">
            <SegmentedTabs
              look="counts"
              tabs={MARKETING_STATUS_TABS.map((tab) => ({
                id: tab.id,
                label: tab.label,
                shortLabel: tab.shortLabel,
                count: statusCounts ? statusCounts[tab.id] : undefined,
              }))}
              activeTabId={status}
              onChange={onChangeStatus}
              ariaLabel={`${approval.documentName} status`}
              idPrefix="mkt-status"
            />
          </div>
        )}
        <StickyBackLink to={backPath} />
        <label className="search-box queue-search">
          <SearchIcon size={18} />
          <input
            type="search"
            placeholder={approval.searchPlaceholder}
            aria-label={approval.searchLabel}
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
          <b>{selectedIds.length} selected</b>
          <button
            type="button"
            className="selection-strip-all"
            onClick={allMatchingAreSelected ? onClearSelection : onSelectAllMatching}
            disabled={isSelectingAll}
          >
            {allMatchingAreSelected ? 'Clear all' : `Select all (${matchingCount})`}
          </button>
        </div>
      ) : (
        <>
          <div className="queue-summary">
            <span>
              <b>{hasLoadedStatus ? matchingCount : '–'}</b> {documentNames(matchingCount)} {statusWords}
            </span>
            {selectsWithCheckboxes && canSelect && matchingCount > 0 && (
              <button
                type="button"
                className="queue-select-all"
                onClick={onSelectAllMatching}
                disabled={isSelectingAll}
              >
                Select all ({matchingCount})
              </button>
            )}
            <button type="button" className="queue-sort-label" onClick={onToggleSortOrder}>
              {sortLabel}
            </button>
          </div>

          {trimmedSearchText && hasLoadedStatus && (
            <div className="search-result-chip">
              <span>
                {pluralize(matchingCount, 'result')} for “{trimmedSearchText}”
              </span>
              <button type="button" onClick={() => onChangeSearchText('')}>
                Clear search
              </button>
            </div>
          )}

          {!selectsWithCheckboxes && canSelect && !hintIsDismissed && matchingCount > 0 && (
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

      {!hasLoadedStatus ? (
        !errorMessage && <MarketingDocumentRowsSkeleton approval={approval} status={status} layout={rowLayout} />
      ) : totalCount === 0 && !trimmedSearchText ? (
        !errorMessage && (
          <div className="queue-empty">
            <span className="queue-empty-icon">
              <CheckIcon size={22} />
            </span>
            {approval.isUnlock ? (
              <>
                <b>All caught up</b>
                No {approval.documentName} is waiting to be unlocked.
              </>
            ) : status === 'awaiting' ? (
              <>
                <b>All caught up</b>
                There are no {approval.documentName}s waiting for approval.
              </>
            ) : (
              <>
                <b>Nothing here</b>
                There are no {approval.documentName}s in {MARKETING_STATUS_LABELS[status]}.
              </>
            )}
          </div>
        )
      ) : matchingCount === 0 ? (
        <div className="queue-empty">
          <b>No results found</b>
          Nothing in {listName} matches “{trimmedSearchText}”. Try a number, worksheet, buyer, brand or style.
        </div>
      ) : (
        <>
          <MarketingDocumentRows
            approval={approval}
            status={status}
            canSelect={canSelect}
            documents={shownDocuments}
            selectedIds={selectedIds}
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

interface MarketingSelectionActionBarProperties {
  approval: MarketingApprovalDefinition
  selectedCount: number
  onChooseAction: (action: MarketingAction) => void
}

/**
 * Bar di bawah layar selama ada dokumen yang dipilih: jumlahnya, lalu Cancel (merah), Return (ungu) dan Approve
 * (hijau), seperti antrean Finance; di menu unlock hanya Unlock (biru). Tombol hapus pilihan sengaja jauh di atas (×),
 * supaya tidak tertukar dengan Cancel.
 */
export function MarketingSelectionActionBar({
  approval,
  selectedCount,
  onChooseAction,
}: MarketingSelectionActionBarProperties) {
  return (
    <div
      className="selection-action-bar mkt-action-bar"
      role="region"
      aria-label={`Actions for selected ${approval.documentName}s`}
    >
      <div className="selection-action-bar-inner">
        <span className="selection-action-bar-count">
          <small>Selected</small>
          <b>{pluralize(selectedCount, approval.documentName)}</b>
        </span>
        {approval.isUnlock ? (
          <button type="button" className="approval-action-button is-unlock" onClick={() => onChooseAction('unlock')}>
            <UnlockIcon size={16} />
            Unlock
          </button>
        ) : (
          <>
            <button type="button" className="approval-action-button is-cancel" onClick={() => onChooseAction('cancel')}>
              Cancel
            </button>
            <button type="button" className="approval-action-button is-return" onClick={() => onChooseAction('return')}>
              Return
            </button>
            <button
              type="button"
              className="approval-action-button is-approve"
              onClick={() => onChooseAction('approve')}
            >
              Approve
            </button>
          </>
        )}
      </div>
    </div>
  )
}
