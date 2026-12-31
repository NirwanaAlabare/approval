import { useRef, useState, type ReactNode } from 'react'

import { BackLink, StickyBackLink } from '@/components/BackLink'
import { CheckIcon, HandPressIcon, SearchIcon, XIcon } from '@/components/icons'
import { pluralize, SegmentedTabs } from '@/features/approval'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

import type { PoGeneralTabDefinition } from '../poGeneral'
import type { PoGeneral, PoGeneralTab } from '../types'
import { PoGeneralRows, PoGeneralRowsSkeleton, type PoGeneralRowLayout } from './PoGeneralRows'

/** Sama dengan antrean Finance, jadi petunjuk "tekan lama" cukup ditutup sekali untuk semua antrean. */
const LONG_PRESS_HINT_STORAGE_KEY = 'approval-long-press-hint-dismissed'

/** Kata di belakang jumlah PO per tab, misalnya "3 POs waiting for you". */
const TAB_SUMMARY_WORDS: Record<PoGeneralTab, string> = {
  waiting: 'waiting for you',
  history: 'approved by you',
}

interface PoGeneralListProperties {
  /** Tujuan tombol Back (halaman grup Purchasing). */
  backPath: string
  /** Judul halaman dalam banner navy. Elemen h1-nya ber-id "queue-page-title". */
  heading: ReactNode
  tabs: PoGeneralTabDefinition[]
  tab: PoGeneralTab
  onChangeTab: (tab: PoGeneralTab) => void
  /** Jumlah PO per tab yang cocok dengan pencarian (angka di tab); undefined selama belum dimuat. */
  tabCounts: Record<PoGeneralTab, number> | undefined
  hasLoadedOnce: boolean
  isLoading: boolean
  errorMessage: string | null
  searchText: string
  onChangeSearchText: (newSearchText: string) => void
  /** Jumlah PO di tab ini yang cocok dengan pencarian (semua halaman). */
  matchingCount: number
  /** Jumlah PO di tab ini tanpa pencarian. */
  tabTotalCount: number
  /** PO yang tampil: satu halaman (tablet, PC), atau yang sudah dimuat saat digulung (HP). */
  shownPos: PoGeneral[]
  selectedIds: number[]
  /** Jumlah PO yang cocok dan bisa dipilih (tab yang menunggu). */
  selectableCount: number
  allSelectableAreSelected: boolean
  selectsWithCheckboxes: boolean
  rowLayout: PoGeneralRowLayout
  onToggleSelection: (id: number) => void
  onSelect: (id: number) => void
  onSelectAllMatching: () => void
  onClearSelection: () => void
  onOpen: (po: PoGeneral) => void
  /** Bagian bawah daftar: tombol halaman (tablet, PC) atau keterangan saat digulung (HP). */
  listFooter: ReactNode
}

/**
 * Daftar PO General, sama dengan daftar General Request: tombol Back, judul, tab (Awaiting {tahap}, My approval
 * history) dan kotak cari yang menempel saat digulung, jumlah PO, bar pilihan, lalu daftar. Hanya PO yang menunggu
 * yang bisa dipilih untuk approve sekaligus.
 */
export function PoGeneralList({
  backPath,
  heading,
  tabs,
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
  shownPos,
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
}: PoGeneralListProperties) {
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
  const tabDefinition = tabs.find((definition) => definition.id === tab) ?? tabs[0]

  return (
    <section className="queue-list" aria-labelledby="queue-page-title">
      <BackLink to={backPath} />
      {heading}

      {/* Tab dan kotak cari menempel di bawah navbar saat daftar digulung, sama dengan General Request. Saat
          menempel, tombol Back kecil muncul di kiri kotak cari. */}
      <div ref={searchBar} className="queue-search-bar has-status-tabs">
        <div className="mkt-status-tabs">
          <SegmentedTabs
            look="counts"
            tabs={tabs.map((definition) => ({
              id: definition.id,
              label: definition.label,
              shortLabel: definition.shortLabel,
              count: tabCounts?.[definition.id],
            }))}
            activeTabId={tab}
            onChange={onChangeTab}
            ariaLabel="PO General approval"
            idPrefix="pog-tab"
          />
        </div>
        <StickyBackLink to={backPath} />
        <label className="search-box queue-search">
          <SearchIcon size={18} />
          <input
            type="search"
            placeholder="Search PO, supplier or item"
            aria-label="Search PO number, supplier, department or item"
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
              <b>{hasLoadedOnce ? matchingCount : '–'}</b> {matchingCount === 1 ? 'PO' : 'POs'} {TAB_SUMMARY_WORDS[tab]}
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
        <PoGeneralRowsSkeleton layout={rowLayout} />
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
          Nothing matches “{trimmedSearchText}”. Try a PO number, supplier, department or item.
        </div>
      ) : (
        <>
          <PoGeneralRows
            pos={shownPos}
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
 * Bar di bawah layar selama ada PO yang dipilih: jumlahnya dan tombol Approve. Return tidak ada di sini karena di NDS
 * return hanya satu per satu (dari detail PO).
 */
export function PoGeneralSelectionBar({ selectedCount, onApprove }: { selectedCount: number; onApprove: () => void }) {
  return (
    <div className="selection-action-bar" role="region" aria-label="Actions for selected POs">
      <div className="selection-action-bar-inner">
        <span className="selection-action-bar-count">
          <small>Selected</small>
          <b>{pluralize(selectedCount, 'PO')}</b>
        </span>
        <button type="button" className="approval-action-button is-approve" onClick={onApprove}>
          Approve
        </button>
      </div>
    </div>
  )
}
