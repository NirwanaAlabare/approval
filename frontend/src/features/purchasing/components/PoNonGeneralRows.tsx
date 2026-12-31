import type { ReactNode } from 'react'

import { CalendarIcon, CheckIcon, ChevronRightIcon } from '@/components/icons'
import {
  formatDate,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  useLongPressSelection,
} from '@/features/approval'

import {
  describePoNonGeneral,
  describePoNonGeneralTotal,
  getPoNonGeneralStatusLabel,
  getPoNonGeneralStatusTone,
  getPoNonGeneralSubmitterInitial,
  getPoNonGeneralTotals,
  tabAllowsSelection,
  type PoNonGeneralStatusTone,
} from '../poNonGeneral'
import type { PoNonGeneral, PoNonGeneralTab } from '../types'
import { CurrencyTotalLines } from './FtrParts'

/**
 * "stacked" = tiap PO satu kartu dengan isi bertumpuk (HP, layar sempit);
 * "row" = semua PO dalam satu kartu berbentuk tabel ringkas, satu baris per PO (layar lebar).
 */
export type PoNonGeneralRowLayout = 'stacked' | 'row'

interface PoNonGeneralRowsProperties {
  pos: PoNonGeneral[]
  tab: PoNonGeneralTab
  selectedIds: number[]
  /** true kalau ada PO yang dipilih. */
  isSelecting: boolean
  /**
   * true (tablet, PC): kotak centang kecil untuk PO yang bisa dipilih, dan klik baris selalu membuka detail.
   * false (HP): kotak inisial pembuat PO; selama memilih, ketuk kartu memilih/melepas.
   */
  selectsWithCheckboxes: boolean
  layout: PoNonGeneralRowLayout
  onToggleSelection: (id: number) => void
  /** Dipanggil saat kartu ditekan lama (layar sentuh): PO itu ikut dipilih. */
  onSelect: (id: number) => void
  onOpen: (po: PoNonGeneral) => void
}

/** Kelas warna label status, sama dengan PO General. */
const STATUS_BADGE_CLASSES: Record<PoNonGeneralStatusTone, string> = {
  approved: 'pvl-card-age mkt-status-badge is-approved',
  waiting: 'pvl-card-age is-aging',
  returned: 'pvl-card-age mkt-status-badge is-cancel',
  cancelled: 'pvl-card-age mkt-status-badge',
}

/** Garis warna di kiri kartu Approved / Cancelled. */
const STATUS_STRIPE_CLASSES: Record<PoNonGeneralStatusTone, string> = {
  approved: 'is-fresh',
  waiting: 'is-aging',
  returned: 'is-late',
  cancelled: '',
}

/**
 * Label di kanan baris: di tab Awaiting dan Unlock requests sudah berapa lama menunggu (hijau, kuning, merah kalau
 * terlalu lama, sama dengan antrean lain); di tab Approved dan Cancelled status PO sekarang.
 */
export function PoNonGeneralBadge({ po }: { po: PoNonGeneral }) {
  if (!tabAllowsSelection(po.tab)) {
    return (
      <span className={STATUS_BADGE_CLASSES[getPoNonGeneralStatusTone(po)]}>
        {getPoNonGeneralStatusLabel(po.status)}
      </span>
    )
  }
  const severity = getWaitingSeverity(po.waitingSince)
  return (
    <span className={`pvl-card-age is-${severity}`}>
      {severity === 'overdue' ? `Late · ${getWaitingDays(po.waitingSince)}d` : formatWaitingTime(po.waitingSince)}
    </span>
  )
}

function getStripeClass(po: PoNonGeneral) {
  if (!tabAllowsSelection(po.tab)) return STATUS_STRIPE_CLASSES[getPoNonGeneralStatusTone(po)]
  const severity = getWaitingSeverity(po.waitingSince)
  return severity === 'overdue' ? 'is-late' : `is-${severity}`
}

/** Total PO dengan keterangan jumlah barang dan PPN di bawahnya. */
export function PoNonGeneralTotal({ po }: { po: PoNonGeneral }) {
  return (
    <>
      <CurrencyTotalLines totals={getPoNonGeneralTotals(po)} />
      <small className="pog-total-note">{describePoNonGeneralTotal(po)}</small>
    </>
  )
}

/** "Rev 1" (revisi setelah di-unlock) dan "Unlock request" di samping nomor PO, sama dengan tanda di NDS. */
export function PoNonGeneralTags({ po }: { po: PoNonGeneral }) {
  return (
    <>
      {po.revision > 0 && (
        <span className="pog-rev" title={`Revision ${po.revision}`}>
          Rev {po.revision}
        </span>
      )}
      {po.unlockRequest && (
        <span className="pon-unlock-tag" title={`Reason: ${po.unlockRequest.reason}`}>
          Unlock request
        </span>
      )}
    </>
  )
}

/**
 * Daftar PO Non General dengan bentuk dan perilaku yang sama dengan daftar PO General: klik untuk membuka detail;
 * untuk memilih beberapa PO, di HP tekan lama kartunya, di tablet dan PC centang kotak di kirinya.
 */
export function PoNonGeneralRows({
  pos,
  tab,
  selectedIds,
  isSelecting,
  selectsWithCheckboxes,
  layout,
  onToggleSelection,
  onSelect,
  onOpen,
}: PoNonGeneralRowsProperties) {
  // Tekan lama hanya untuk layar sentuh; dengan mouse pakai kotak centang.
  const { pressHandlers, clickFollowsLongPress, clickCheckbox } = useLongPressSelection(onSelect)
  const canSelect = tabAllowsSelection(tab)

  function clickCard(po: PoNonGeneral) {
    if (clickFollowsLongPress()) return
    if (isSelecting && !selectsWithCheckboxes && canSelect) onToggleSelection(po.id)
    else onOpen(po)
  }

  const listClassName = [
    'pvl-cards',
    `is-${layout}`,
    isSelecting && 'is-selecting',
    selectsWithCheckboxes && 'shows-checkboxes',
  ]
    .filter(Boolean)
    .join(' ')

  const items = pos.map((po) => {
    const isSelected = selectedIds.includes(po.id)
    const cardClassName = ['pvl-card', isSelected && 'is-selected', getStripeClass(po)].filter(Boolean).join(' ')
    const initial = getPoNonGeneralSubmitterInitial(po)
    const description = describePoNonGeneral(po)
    const submittedBy = po.submittedBy || '-'

    const checkbox = canSelect ? (
      <label className="pvl-card-check" onClick={clickCheckbox}>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelection(po.id)}
          aria-label={`Select ${po.number}`}
        />
        {selectsWithCheckboxes ? (
          <span className="pvl-checkbox" aria-hidden="true">
            {isSelected && <CheckIcon size={13} />}
          </span>
        ) : (
          // HP: kotak inisial pembuat PO yang berubah jadi tanda centang saat dipilih.
          <span className="pvl-card-avatar" aria-hidden="true">
            {isSelected ? <CheckIcon size={20} /> : initial}
          </span>
        )}
      </label>
    ) : selectsWithCheckboxes ? (
      <span aria-hidden="true" />
    ) : (
      <span className="pvl-card-check">
        <span className="pvl-card-avatar" aria-hidden="true">
          {initial}
        </span>
      </span>
    )

    // Tombol ini supaya PO bisa dibuka dengan keyboard; kliknya diteruskan ke kartu.
    const numberButton = (
      <button type="button" className="pvl-card-number">
        {po.number}
      </button>
    )

    let cardContent: ReactNode
    if (layout === 'row') {
      cardContent = (
        <>
          {checkbox}
          <div className="pvl-card-title">
            <span className="pog-number-line">
              {numberButton}
              <PoNonGeneralTags po={po} />
            </span>
            {/* Layar yang belum cukup lebar untuk semua kolom: pembuat dan tanggal di sini. */}
            <span className="pvl-row-inline-meta pvl-rows-narrow-only">
              <span>{submittedBy}</span>
              <span>{formatDate(po.date)}</span>
              <span>Due {formatDate(po.expectedDate)}</span>
            </span>
            {description && <p className="pvl-card-description">{description}</p>}
          </div>
          <span className="pvl-row-creator pvl-rows-wide-only">
            <span className="pvl-row-avatar" aria-hidden="true">
              {initial}
            </span>
            <span>{submittedBy}</span>
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">
            <CalendarIcon size={13} />
            {formatDate(po.date)}
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">{formatDate(po.expectedDate)}</span>
          <span className="pvl-row-amount">
            <PoNonGeneralTotal po={po} />
          </span>
          <span className="pvl-row-age">
            <PoNonGeneralBadge po={po} />
          </span>
          <span className="pvl-row-chevron" aria-hidden="true">
            <ChevronRightIcon size={16} />
          </span>
        </>
      )
    } else {
      cardContent = (
        <>
          <div className="pvl-card-head">
            {checkbox}
            <div className="pvl-card-title">
              <span className="pog-number-line">
                {numberButton}
                <PoNonGeneralTags po={po} />
              </span>
              <span>Submitted by {submittedBy}</span>
            </div>
            <PoNonGeneralBadge po={po} />
          </div>

          {description && <p className="pvl-card-description">{description}</p>}

          <div className="pvl-card-box">
            <div className="pvl-card-amount">
              <small>Total</small>
              <PoNonGeneralTotal po={po} />
            </div>
            <div className="pvl-card-meta">
              <span>
                <CalendarIcon size={12} />
                {formatDate(po.date)}
              </span>
              <span>Due {formatDate(po.expectedDate)}</span>
            </div>
          </div>
        </>
      )
    }

    return (
      <li
        key={po.id}
        className={cardClassName}
        {...(canSelect ? pressHandlers(po.id) : {})}
        onContextMenu={(event) => {
          // Menu bawaan browser saat ditekan lama hanya dimatikan di HP (tempat tekan lama dipakai).
          if (!selectsWithCheckboxes && canSelect) event.preventDefault()
        }}
        onClick={() => clickCard(po)}
      >
        {cardContent}
      </li>
    )
  })

  if (layout === 'stacked') return <ul className={listClassName}>{items}</ul>

  return (
    <div className="pvl-rows">
      <PoNonGeneralRowsHeader tab={tab} />
      <ul className={listClassName}>{items}</ul>
    </div>
  )
}

/** Judul kolom tabel ringkas (layar lebar). Kolomnya sama dengan isi tiap baris. */
function PoNonGeneralRowsHeader({ tab }: { tab: PoNonGeneralTab }) {
  return (
    <div className="pvl-rows-header" aria-hidden="true">
      <span />
      <span>PO</span>
      <span className="pvl-rows-wide-only">Submitted by</span>
      <span className="pvl-rows-wide-only">PO date</span>
      <span className="pvl-rows-wide-only">Due date</span>
      <span className="is-right">Total</span>
      <span className="is-center">{tabAllowsSelection(tab) ? 'Waiting' : 'Status'}</span>
      <span />
    </div>
  )
}

/** Kerangka saat daftar pertama kali dimuat, mengikuti bentuk daftarnya. */
export function PoNonGeneralRowsSkeleton({ layout }: { layout: PoNonGeneralRowLayout }) {
  const placeholders = (
    <ul className={`pvl-cards is-${layout}`} aria-busy="true" aria-label="Loading">
      {[1, 2, 3].map((placeholder) => (
        <li key={placeholder} className="pvl-card is-skeleton" />
      ))}
    </ul>
  )

  if (layout === 'stacked') return placeholders

  return (
    <div className="pvl-rows">
      <PoNonGeneralRowsHeader tab="waiting" />
      {placeholders}
    </div>
  )
}
