import type { ReactNode } from 'react'

import { CalendarIcon, CheckIcon, ChevronRightIcon } from '@/components/icons'
import {
  formatDate,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  pluralize,
  useLongPressSelection,
} from '@/features/approval'

import type { PurchasingApprovalDefinition } from '../purchasingApprovals'
import type { FtrDocument } from '../types'
import { CurrencyTotalLines, DownPaymentLines } from './FtrParts'

/**
 * "stacked" = tiap FTR satu kartu dengan isi bertumpuk (HP, layar sempit);
 * "row" = semua FTR dalam satu kartu berbentuk tabel ringkas, satu baris per FTR (layar lebar).
 */
export type FtrRowLayout = 'stacked' | 'row'

interface FtrQueueRowsProperties {
  approval: PurchasingApprovalDefinition
  ftrs: FtrDocument[]
  selectedNumbers: string[]
  /** true kalau ada FTR yang dipilih (di halaman mana pun). */
  isSelecting: boolean
  /**
   * true (tablet, PC): kotak centang kecil selalu tampil, dan klik baris selalu membuka detail.
   * false (HP): kotak inisial pembuat; selama memilih, ketuk kartu memilih/melepas.
   */
  selectsWithCheckboxes: boolean
  layout: FtrRowLayout
  onToggleSelection: (number: string) => void
  /** Dipanggil saat kartu ditekan lama (layar sentuh): FTR itu ikut dipilih. */
  onSelect: (number: string) => void
  onOpen: (ftr: FtrDocument) => void
}

/** Supplier dan nomor PO dalam satu baris, seperti kolom Supplier dan No PO di halaman PHP. */
function describe(ftr: FtrDocument) {
  return [ftr.supplier, ftr.poNumbers.join(', ')].filter(Boolean).join(' · ')
}

/**
 * Daftar FTR yang menunggu approval, dengan bentuk dan perilaku yang sama dengan daftar PVL di Finance: klik untuk
 * membuka detail; untuk memilih beberapa, di HP tekan lama kartunya, di tablet dan PC centang kotak di kirinya.
 */
export function FtrQueueRows({
  approval,
  ftrs,
  selectedNumbers,
  isSelecting,
  selectsWithCheckboxes,
  layout,
  onToggleSelection,
  onSelect,
  onOpen,
}: FtrQueueRowsProperties) {
  // Tekan lama hanya untuk layar sentuh; dengan mouse pakai kotak centang.
  const { pressHandlers, clickFollowsLongPress, clickCheckbox } = useLongPressSelection(onSelect)

  function clickCard(ftr: FtrDocument) {
    if (clickFollowsLongPress()) return
    if (isSelecting && !selectsWithCheckboxes) onToggleSelection(ftr.number)
    else onOpen(ftr)
  }

  const listClassName = [
    'pvl-cards',
    `is-${layout}`,
    isSelecting && 'is-selecting',
    selectsWithCheckboxes && 'shows-checkboxes',
  ]
    .filter(Boolean)
    .join(' ')

  const items = ftrs.map((ftr) => {
    const isSelected = selectedNumbers.includes(ftr.number)
    const waitingSeverity = getWaitingSeverity(ftr.createdAt)
    const isLate = waitingSeverity === 'overdue'
    // Garis di kiri kartu, warnanya sama dengan label lama menunggu.
    const cardClassName = ['pvl-card', isSelected && 'is-selected', isLate ? 'is-late' : `is-${waitingSeverity}`]
      .filter(Boolean)
      .join(' ')
    const creatorName = ftr.createdBy || '-'
    const creatorInitial = (ftr.createdBy[0] ?? '?').toUpperCase()
    const description = describe(ftr)
    const poCount = pluralize(ftr.poNumbers.length, 'PO')

    const checkbox = (
      <label className="pvl-card-check" onClick={clickCheckbox}>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelection(ftr.number)}
          aria-label={`Select ${ftr.number}`}
        />
        {selectsWithCheckboxes ? (
          <span className="pvl-checkbox" aria-hidden="true">
            {isSelected && <CheckIcon size={13} />}
          </span>
        ) : (
          // HP: kotak inisial pembuat yang berubah jadi tanda centang saat dipilih.
          <span className="pvl-card-avatar" aria-hidden="true">
            {isSelected ? <CheckIcon size={20} /> : creatorInitial}
          </span>
        )}
      </label>
    )

    // Tombol ini supaya FTR bisa dibuka dengan keyboard; kliknya diteruskan ke kartu.
    const numberButton = (
      <button type="button" className="pvl-card-number">
        {ftr.number}
      </button>
    )

    const waitingBadge = (
      <span className={`pvl-card-age is-${waitingSeverity}`}>
        {isLate ? `Late · ${getWaitingDays(ftr.createdAt)}d` : formatWaitingTime(ftr.createdAt)}
      </span>
    )

    const amount = (
      <>
        <CurrencyTotalLines totals={ftr.totals} />
        {ftr.downPaymentTotals && <DownPaymentLines totals={ftr.downPaymentTotals} />}
      </>
    )

    let cardContent: ReactNode
    if (layout === 'row') {
      cardContent = (
        <>
          {checkbox}
          <div className="pvl-card-title">
            {numberButton}
            {/* Layar yang belum cukup lebar untuk semua kolom: pembuat, tanggal dan jumlah PO di sini. */}
            <span className="pvl-row-inline-meta pvl-rows-narrow-only">
              <span>{creatorName}</span>
              <span>{formatDate(ftr.date)}</span>
              <span>{poCount}</span>
            </span>
            {description && <p className="pvl-card-description">{description}</p>}
          </div>
          <span className="pvl-row-creator pvl-rows-wide-only">
            <span className="pvl-row-avatar" aria-hidden="true">
              {creatorInitial}
            </span>
            <span>{creatorName}</span>
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">
            <CalendarIcon size={13} />
            {formatDate(ftr.date)}
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">{ftr.poNumbers.length}</span>
          <span className="pvl-row-amount">{amount}</span>
          <span className="pvl-row-age">{waitingBadge}</span>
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
              {numberButton}
              <span>Created by {creatorName}</span>
            </div>
            {waitingBadge}
          </div>

          {description && <p className="pvl-card-description">{description}</p>}

          <div className="pvl-card-box">
            <div className="pvl-card-amount">
              <small>{approval.totalLabel}</small>
              {amount}
            </div>
            <div className="pvl-card-meta">
              <span>
                <CalendarIcon size={12} />
                {formatDate(ftr.date)}
              </span>
              <span>{poCount}</span>
            </div>
          </div>
        </>
      )
    }

    return (
      <li
        key={ftr.number}
        className={cardClassName}
        {...pressHandlers(ftr.number)}
        onContextMenu={(event) => {
          // Menu bawaan browser saat ditekan lama hanya dimatikan di HP (tempat tekan lama dipakai).
          if (!selectsWithCheckboxes) event.preventDefault()
        }}
        onClick={() => clickCard(ftr)}
      >
        {cardContent}
      </li>
    )
  })

  if (layout === 'stacked') return <ul className={listClassName}>{items}</ul>

  return (
    <div className="pvl-rows">
      <FtrRowsHeader approval={approval} />
      <ul className={listClassName}>{items}</ul>
    </div>
  )
}

/** Judul kolom tabel ringkas (layar lebar). Kolomnya sama dengan isi tiap baris. */
function FtrRowsHeader({ approval }: { approval: PurchasingApprovalDefinition }) {
  return (
    <div className="pvl-rows-header" aria-hidden="true">
      <span />
      <span>{approval.documentName}</span>
      <span className="pvl-rows-wide-only">Created by</span>
      <span className="pvl-rows-wide-only">FTR date</span>
      <span className="pvl-rows-wide-only">POs</span>
      <span className="is-right">{approval.totalLabel}</span>
      <span className="is-center">Waiting</span>
      <span />
    </div>
  )
}

/** Kerangka saat daftar pertama kali dimuat, mengikuti bentuk daftarnya. */
export function FtrQueueRowsSkeleton({
  approval,
  layout,
}: {
  approval: PurchasingApprovalDefinition
  layout: FtrRowLayout
}) {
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
      <FtrRowsHeader approval={approval} />
      {placeholders}
    </div>
  )
}
