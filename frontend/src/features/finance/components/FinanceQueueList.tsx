import { useRef, useState, type ReactNode } from 'react'

import { BackLink, StickyBackLink } from '@/components/BackLink'
import { CheckIcon, HandPressIcon, SearchIcon, SortIcon, XIcon } from '@/components/icons'
import { pluralize, SegmentedTabs } from '@/features/approval'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

import { ALL_TYPES_TAB, type FinanceApprovalDefinition } from '../financeApprovals'
import type { FinanceAction, FinanceDocument } from '../types'
import { FinanceQueueRows, FinanceQueueRowsSkeleton, type FinanceRowLayout } from './FinanceQueueRows'

/** Sama dengan antrean Finance, jadi petunjuk "tekan lama" cukup ditutup sekali untuk semua antrean. */
const LONG_PRESS_HINT_STORAGE_KEY = 'approval-long-press-hint-dismissed'

export type FinanceSortOrder = 'oldest-first' | 'newest-first'

interface FinanceQueueListProperties {
  approval: FinanceApprovalDefinition
  /** Tujuan tombol Back (halaman grup Finance). */
  backPath: string
  /** Judul halaman dalam banner navy. Elemen h1-nya ber-id "queue-page-title". */
  heading: ReactNode
  totalCount: number
  hasLoadedOnce: boolean
  isLoading: boolean
  errorMessage: string | null
  /** Tab tipe yang aktif dan jumlah dokumen per tab (hanya untuk menu yang punya tab tipe). */
  typeTab: string
  typeCounts: Record<string, number> | null
  onChangeTypeTab: (newTypeTab: string) => void
  searchText: string
  onChangeSearchText: (newSearchText: string) => void
  sortOrder: FinanceSortOrder
  onToggleSortOrder: () => void
  /** Jumlah dokumen di tab ini yang cocok dengan pencarian (semua halaman). */
  matchingCount: number
  /** Dokumen yang tampil: satu halaman (tablet, PC), atau yang sudah dimuat saat digulung (HP). */
  shownDocuments: FinanceDocument[]
  selectedNumbers: string[]
  allMatchingAreSelected: boolean
  selectsWithCheckboxes: boolean
  rowLayout: FinanceRowLayout
  onToggleSelection: (number: string) => void
  onSelect: (number: string) => void
  onSelectAllMatching: () => void
  onClearSelection: () => void
  onOpen: (document: FinanceDocument) => void
  /** Bagian bawah daftar: tombol halaman (tablet, PC) atau keterangan saat digulung (HP). */
  listFooter: ReactNode
}

/**
 * Antrean dokumen Finance, sama dengan antrean PVL: tombol Back, judul, (tab tipe,) pencarian dengan tombol urutkan,
 * jumlah dokumen, bar pilihan, lalu daftar. Di HP beberapa dokumen dipilih dengan tekan lama; di tablet dan PC dengan
 * kotak centang.
 */
export function FinanceQueueList({
  approval,
  backPath,
  heading,
  totalCount,
  hasLoadedOnce,
  isLoading,
  errorMessage,
  typeTab,
  typeCounts,
  onChangeTypeTab,
  searchText,
  onChangeSearchText,
  sortOrder,
  onToggleSortOrder,
  matchingCount,
  shownDocuments,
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
}: FinanceQueueListProperties) {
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
  const hasTypeTabs = approval.typeTabs.length > 0
  const isFilteredByType = hasTypeTabs && typeTab !== ALL_TYPES_TAB

  return (
    <section className="queue-list" aria-labelledby="queue-page-title">
      <BackLink to={backPath} />
      {heading}

      {/* Kotak cari (dan tab tipe) menempel di bawah navbar saat daftar digulung; saat menempel, tombol Back kecil
          muncul di kiri kotak cari. */}
      <div ref={searchBar} className={hasTypeTabs ? 'queue-search-bar has-status-tabs' : 'queue-search-bar'}>
        {hasTypeTabs && (
          <div className="mkt-status-tabs">
            <SegmentedTabs
              look="counts"
              tabs={[
                { id: ALL_TYPES_TAB, label: 'All', count: typeCounts?.[ALL_TYPES_TAB] },
                ...approval.typeTabs.map((tab) => ({
                  id: tab.type,
                  label: tab.type,
                  shortLabel: tab.shortLabel,
                  count: typeCounts?.[tab.type],
                })),
              ]}
              activeTabId={typeTab}
              onChange={onChangeTypeTab}
              ariaLabel={`${approval.title} ${approval.typeLabel.toLowerCase()}`}
              idPrefix="fin-tab"
            />
          </div>
        )}
        <StickyBackLink to={backPath} />
        <label className="search-box queue-search">
          <SearchIcon size={18} />
          <input
            type="search"
            placeholder={approval.searchPlaceholder}
            aria-label={`Search ${approval.documentName} number, ${approval.partyLabel.toLowerCase() || 'description'} or creator`}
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
              {totalCount === 1 ? approval.documentName : approval.pluralDocumentName}
              {isFilteredByType ? ` ${typeTab}` : ''} waiting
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
        <FinanceQueueRowsSkeleton approval={approval} layout={rowLayout} />
      ) : totalCount === 0 ? (
        !errorMessage && (
          <div className="queue-empty">
            <span className="queue-empty-icon">
              <CheckIcon size={22} />
            </span>
            <b>All caught up</b>
            There are no {isFilteredByType ? `${typeTab} ` : ''}
            {approval.pluralDocumentName.toLowerCase()} waiting for approval.
          </div>
        )
      ) : matchingCount === 0 ? (
        <div className="queue-empty">
          <b>No results found</b>
          Nothing matches “{trimmedSearchText}”. Try a number, {approval.partyLabel.toLowerCase() || 'description'},
          creator or date.
        </div>
      ) : (
        <>
          <FinanceQueueRows
            approval={approval}
            documents={shownDocuments}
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
 * Bar di bawah layar selama ada dokumen yang dipilih: jumlahnya, lalu tombol Cancel (merah, kalau menu ini punya
 * cancel) dan Approve (hijau), sama dengan antrean Finance.
 */
export function FinanceSelectionActionBar({
  approval,
  selectedCount,
  onChooseAction,
}: {
  approval: FinanceApprovalDefinition
  selectedCount: number
  onChooseAction: (action: FinanceAction) => void
}) {
  return (
    <div
      className="selection-action-bar"
      role="region"
      aria-label={`Actions for selected ${approval.pluralDocumentName.toLowerCase()}`}
    >
      <div className="selection-action-bar-inner">
        <span className="selection-action-bar-count">
          <small>Selected</small>
          <b>{pluralize(selectedCount, approval.documentName, approval.pluralDocumentName)}</b>
        </span>
        {approval.canCancel && (
          <button type="button" className="approval-action-button is-cancel" onClick={() => onChooseAction('cancel')}>
            Cancel
          </button>
        )}
        <button type="button" className="approval-action-button is-approve" onClick={() => onChooseAction('approve')}>
          Approve
        </button>
      </div>
    </div>
  )
}
