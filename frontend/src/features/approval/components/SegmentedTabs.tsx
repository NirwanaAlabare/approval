import type { KeyboardEvent, ReactNode } from 'react'

export interface SegmentedTab<TabId extends string> {
  id: TabId
  label: string
  /** Label lebih pendek yang dipakai di layar HP supaya semua tab muat dalam satu baris. */
  shortLabel?: string
  icon?: ReactNode
  /** Angka kecil di sebelah label (misalnya jumlah baris). Tidak ditampilkan kalau undefined. */
  count?: ReactNode
}

interface SegmentedTabsProperties<TabId extends string> {
  tabs: SegmentedTab<TabId>[]
  activeTabId: TabId
  onChange: (tabId: TabId) => void
  ariaLabel: string
  /**
   * Awalan id elemen. Tombol tab mendapat id `${idPrefix}-tab-${id}`, dan panel isinya
   * memakai `SegmentedTabPanel` dengan `idPrefix` yang sama.
   */
  idPrefix: string
  /**
   * labels (bawaan): nama tab dengan angka kecil di sampingnya. counts: angka besar di atas nama tab, untuk tab yang
   * angkanya penting (tab status antrean); angka yang belum dimuat tampil "–".
   */
  look?: 'labels' | 'counts'
}

/**
 * Deretan tab bergaya "segmented control": satu bar dengan kotak sama lebar, jadi semua tab selalu terlihat dan
 * tidak pernah perlu digeser ke samping. Mengikuti pola tab yang umum: hanya tab aktif yang bisa difokus dengan Tab,
 * panah kiri/kanan berpindah tab.
 */
export function SegmentedTabs<TabId extends string>({
  tabs,
  activeTabId,
  onChange,
  ariaLabel,
  idPrefix,
  look = 'labels',
}: SegmentedTabsProperties<TabId>) {
  function switchTabWithArrowKeys(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()

    const currentIndex = tabs.findIndex((tab) => tab.id === activeTabId)
    const step = event.key === 'ArrowRight' ? 1 : -1
    const nextTabId = tabs[(currentIndex + step + tabs.length) % tabs.length].id
    onChange(nextTabId)
    document.getElementById(`${idPrefix}-tab-${nextTabId}`)?.focus()
  }

  return (
    <div
      className={look === 'counts' ? 'segmented-tabs is-counts' : 'segmented-tabs'}
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          id={`${idPrefix}-tab-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={activeTabId === tab.id}
          aria-controls={`${idPrefix}-panel-${tab.id}`}
          tabIndex={activeTabId === tab.id ? 0 : -1}
          className="segmented-tab"
          onClick={() => onChange(tab.id)}
          onKeyDown={switchTabWithArrowKeys}
        >
          {look === 'counts' ? (
            <>
              <b className={tab.count === 0 ? 'segmented-tab-count is-zero' : 'segmented-tab-count'}>
                {tab.count ?? '–'}
              </b>
              <span className="segmented-tab-name">
                <TabLabel tab={tab} />
              </span>
            </>
          ) : (
            <>
              {tab.icon}
              <TabLabel tab={tab} />
              {tab.count !== undefined && <span className="count-pill">{tab.count}</span>}
            </>
          )}
        </button>
      ))}
    </div>
  )
}

/** Nama tab; kalau ada nama pendek, nama pendek yang tampil di HP. */
function TabLabel<TabId extends string>({ tab }: { tab: SegmentedTab<TabId> }) {
  if (!tab.shortLabel) return tab.label
  return (
    <>
      <span className="segmented-tab-label">{tab.label}</span>
      <span className="segmented-tab-short-label">{tab.shortLabel}</span>
    </>
  )
}

/** Wadah isi tab yang sedang aktif, tersambung ke tombolnya lewat id. */
export function SegmentedTabPanel({ idPrefix, tabId, children }: { idPrefix: string; tabId: string; children: ReactNode }) {
  return (
    <div id={`${idPrefix}-panel-${tabId}`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-${tabId}`}>
      {children}
    </div>
  )
}
