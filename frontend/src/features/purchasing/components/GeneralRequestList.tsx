import { useRef, useState, type ReactNode } from 'react'

import { BackLink, StickyBackLink } from '@/components/BackLink'
import { CheckIcon, HandPressIcon, SearchIcon, XIcon } from '@/components/icons'
import { pluralize, SegmentedTabs } from '@/features/approval'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

import { GENERAL_REQUEST_TABS } from '../generalRequests'
import type { GeneralRequest, GeneralRequestTab } from '../types'
import { GeneralRequestRows, GeneralRequestRowsSkeleton, type GeneralRequestRowLayout } from './GeneralRequestRows'

/** Sama dengan antrean Finance, jadi petunjuk "tekan lama" cukup ditutup sekali untuk semua antrean. */
const LONG_PRESS_HINT_STORAGE_KEY = 'approval-long-press-hint-dismissed'

/** Kata di belakang jumlah request per tab, misalnya "3 requests waiting for you". */
const TAB_SUMMARY_WORDS: Record<GeneralRequestTab, string> = {
  waiting: 'waiting for you',
  approved: 'approved by you',
  rejected: 'rejected',
  cancelled: 'cancelled by the requester',
}

interface GeneralRequestListProperties {
  /** Tujuan tombol Back (halaman grup Purchasing). */
  backPath: string
  /** Judul halaman dalam banner navy. Elemen h1-nya ber-id "queue-page-title". */
  heading: ReactNode
  tab: GeneralRequestTab
  onChangeTab: (tab: GeneralRequestTab) => void
  /** Jumlah request per tab yang cocok dengan pencarian (angka di tab); undefined selama belum dimuat. */
  tabCounts: Record<GeneralRequestTab, number> | undefined
  hasLoadedOnce: boolean
  isLoading: boolean
  errorMessage: string | null
  searchText: string
  onChangeSearchText: (newSearchText: string) => void
  /** Jumlah request di tab ini yang cocok dengan pencarian (semua halaman). */
  matchingCount: number
  /** Jumlah request di tab ini tanpa pencarian. */
  tabTotalCount: number
  /** Request yang tampil: satu halaman (tablet, PC), atau yang sudah dimuat saat digulung (HP). */
  shownRequests: GeneralRequest[]
  selectedIds: number[]
  /** Jumlah request yang cocok dan masih bisa diputuskan (yang bisa dipilih). */
  selectableCount: number
  allSelectableAreSelected: boolean
  selectsWithCheckboxes: boolean
  rowLayout: GeneralRequestRowLayout
  onToggleSelection: (id: number) => void
  onSelect: (id: number) => void
  onSelectAllMatching: () => void
  onClearSelection: () => void
  onOpen: (request: GeneralRequest) => void
  /** Bagian bawah daftar: tombol halaman (tablet, PC) atau keterangan saat digulung (HP). */
  listFooter: ReactNode
}

/**
 * Daftar General Request, sama dengan antrean FTR dan Marketing: tombol Back, judul, tab status (Waiting for me,
 * Approved, Rejected, Cancelled) dan kotak cari yang menempel saat digulung, jumlah request, bar pilihan, lalu
 * daftar. Hanya request yang menunggu keputusan user ini yang bisa dipilih untuk approve sekaligus.
 */
export function GeneralRequestList({
  backPath,
  heading,
  tab,
  onChangeTab,
  tabCounts,
  hasLoadedOnce,
  isLoading,
  errorMessage,
  searchText,
  onChangeSearchText,
  matchingCount,
  tabTotalCount,
  shownRequests,
  selectedIds,
  selectableCount,
  allSelectableAreSelected,
  selectsWithCheckboxes,
  rowLayout,
  onToggleSelection,
  onSelect,
  onSelectAllMatching,
  onClearSelection,
  onOpen,
  listFooter,
}: GeneralRequestListProperties) {
  const searchBar = useRef<HTMLDivElement>(null)
  useStuckClass(searchBar)
  // Pindah tab atau mengetik di kotak cari saat bar menempel: bar tetap menempel, banner navy tidak muncul lagi.
  useKeepStuckWhenChanged(searchBar, tab)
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
  const tabDefinition = GENERAL_REQUEST_TABS.find((definition) => definition.id === tab) ?? GENERAL_REQUEST_TABS[0]

  return (
    <section className="queue-list" aria-labelledby="queue-page-title">
      <BackLink to={backPath} />
      {heading}

      {/* Tab status dan kotak cari menempel di bawah navbar saat daftar digulung, sama dengan Costing / BOM. Saat
          menempel, tombol Back kecil muncul di kiri kotak cari. */}
      <div ref={searchBar} className="queue-search-bar has-status-tabs">
        <div className="mkt-status-tabs">
          <SegmentedTabs
            look="counts"
            tabs={GENERAL_REQUEST_TABS.map((definition) => ({
              id: definition.id,
              label: definition.label,
              shortLabel: definition.shortLabel,
              count: tabCounts?.[definition.id],
            }))}
            activeTabId={tab}
            onChange={onChangeTab}
            ariaLabel="General Request status"
            idPrefix="gr-status"
          />
        </div>
        <StickyBackLink to={backPath} />
        <label className="search-box queue-search">
          <SearchIcon size={18} />
          <input
            type="search"
            placeholder="Search request, requester or item"
            aria-label="Search request number, department, requester, item or note"
            value={searchText}
            onChange={(event) => onChangeSearchText(event.target.value)}
          />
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
            onClick={allSelectableAreSelected ? onClearSelection : onSelectAllMatching}
          >
            {allSelectableAreSelected ? 'Clear all' : `Select all (${selectableCount})`}
          </button>
        </div>
      ) : (
        <>
          <div className="queue-summary">
            <span>
              <b>{hasLoadedOnce ? matchingCount : '–'}</b> {matchingCount === 1 ? 'request' : 'requests'}{' '}
              {TAB_SUMMARY_WORDS[tab]}
            </span>
            {selectsWithCheckboxes && selectableCount > 0 && (
              <button type="button" className="queue-select-all" onClick={onSelectAllMatching}>
                Select all ({selectableCount})
              </button>
            )}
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

          {!selectsWithCheckboxes && !hintIsDismissed && selectableCount > 1 && (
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
        <GeneralRequestRowsSkeleton layout={rowLayout} />
      ) : tabTotalCount === 0 ? (
        !errorMessage && (
          <div className="queue-empty">
            <span className="queue-empty-icon">
              <CheckIcon size={22} />
            </span>
            <b>{tab === 'waiting' ? 'All caught up' : 'Nothing here'}</b>
            {tabDefinition.emptyText}
          </div>
        )
      ) : matchingCount === 0 ? (
        <div className="queue-empty">
          <b>No results found</b>
          Nothing matches “{trimmedSearchText}”. Try a request number, department, requester, item or note.
        </div>
      ) : (
        <>
          <GeneralRequestRows
            requests={shownRequests}
            tab={tab}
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

/**
 * Bar di bawah layar selama ada request yang dipilih: jumlahnya dan tombol Approve. Reject tidak ada di sini karena
 * di NDS reject hanya satu per satu (dari detail request).
 */
export function GeneralRequestSelectionBar({
  selectedCount,
  onApprove,
}: {
  selectedCount: number
  onApprove: () => void
}) {
  return (
    <div className="selection-action-bar" role="region" aria-label="Actions for selected requests">
      <div className="selection-action-bar-inner">
        <span className="selection-action-bar-count">
          <small>Selected</small>
          <b>{pluralize(selectedCount, 'request')}</b>
        </span>
        <button type="button" className="approval-action-button is-approve" onClick={onApprove}>
          Approve
        </button>
      </div>
    </div>
  )
}
