import type { ReactNode } from 'react'

import { CalendarIcon, CheckIcon, ChevronRightIcon } from '@/components/icons'
import {
  formatDate,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  useLongPressSelection,
} from '@/features/approval'

import type { FinanceApprovalDefinition } from '../financeApprovals'
import { describeFinanceDocument } from '../financeFormat'
import type { FinanceDocument } from '../types'
import { CurrencyTotalLines, DueDate } from './FinanceParts'

/**
 * "stacked" = tiap dokumen satu kartu dengan isi bertumpuk (HP, layar sempit);
 * "row" = semua dokumen dalam satu kartu berbentuk tabel ringkas, satu baris per dokumen (layar lebar).
 */
export type FinanceRowLayout = 'stacked' | 'row'

interface FinanceQueueRowsProperties {
  approval: FinanceApprovalDefinition
  documents: FinanceDocument[]
  selectedNumbers: string[]
  /** true kalau ada dokumen yang dipilih (di halaman mana pun). */
  isSelecting: boolean
  /**
   * true (tablet, PC): kotak centang kecil selalu tampil, dan klik baris selalu membuka detail.
   * false (HP): kotak inisial pembuat; selama memilih, ketuk kartu memilih/melepas.
   */
  selectsWithCheckboxes: boolean
  layout: FinanceRowLayout
  onToggleSelection: (number: string) => void
  /** Dipanggil saat kartu ditekan lama (layar sentuh): dokumen itu ikut dipilih. */
  onSelect: (number: string) => void
  onOpen: (document: FinanceDocument) => void
}

/** Isi kolom kecil: jatuh tempo (payment voucher) atau tipe dokumen. */
function SmallColumn({ approval, document }: { approval: FinanceApprovalDefinition; document: FinanceDocument }) {
  if (approval.hasDueDate) return <DueDate dueDate={document.dueDate} />
  return <>{document.type || '-'}</>
}

/**
 * Daftar dokumen yang menunggu approval, dengan bentuk dan perilaku yang sama dengan daftar PVL di Finance: klik untuk
 * membuka detail; untuk memilih beberapa, di HP tekan lama kartunya, di tablet dan PC centang kotak di kirinya.
 */
export function FinanceQueueRows({
  approval,
  documents,
  selectedNumbers,
  isSelecting,
  selectsWithCheckboxes,
  layout,
  onToggleSelection,
  onSelect,
  onOpen,
}: FinanceQueueRowsProperties) {
  // Tekan lama hanya untuk layar sentuh; dengan mouse pakai kotak centang.
  const { pressHandlers, clickFollowsLongPress, clickCheckbox } = useLongPressSelection(onSelect)

  function clickCard(document: FinanceDocument) {
    if (clickFollowsLongPress()) return
    if (isSelecting && !selectsWithCheckboxes) onToggleSelection(document.number)
    else onOpen(document)
  }

  const listClassName = [
    'pvl-cards',
    `is-${layout}`,
    isSelecting && 'is-selecting',
    selectsWithCheckboxes && 'shows-checkboxes',
  ]
    .filter(Boolean)
    .join(' ')

  const items = documents.map((document) => {
    const isSelected = selectedNumbers.includes(document.number)
    const waitingSeverity = getWaitingSeverity(document.waitingSince)
    const isLate = waitingSeverity === 'overdue'
    // Garis di kiri kartu, warnanya sama dengan label lama menunggu.
    const cardClassName = ['pvl-card', isSelected && 'is-selected', isLate ? 'is-late' : `is-${waitingSeverity}`]
      .filter(Boolean)
      .join(' ')
    const creatorName = document.createdBy || '-'
    const creatorInitial = (document.createdBy[0] ?? '?').toUpperCase()
    const description = describeFinanceDocument(approval, document)

    const checkbox = (
      <label className="pvl-card-check" onClick={clickCheckbox}>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelection(document.number)}
          aria-label={`Select ${document.displayNumber}`}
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

    // Tombol ini supaya dokumen bisa dibuka dengan keyboard; kliknya diteruskan ke kartu.
    const numberButton = (
      <button type="button" className="pvl-card-number">
        {document.displayNumber}
      </button>
    )

    const waitingBadge = (
      <span className={`pvl-card-age is-${waitingSeverity}`}>
        {isLate ? `Late · ${getWaitingDays(document.waitingSince)}d` : formatWaitingTime(document.waitingSince)}
      </span>
    )

    const amount = <CurrencyTotalLines totals={document.totals} />
    const smallColumn = <SmallColumn approval={approval} document={document} />

    let cardContent: ReactNode
    if (layout === 'row') {
      cardContent = (
        <>
          {checkbox}
          <div className="pvl-card-title">
            {numberButton}
            {/* Layar yang belum cukup lebar untuk semua kolom: pembuat, tanggal dan kolom kecil di sini. */}
            <span className="pvl-row-inline-meta pvl-rows-narrow-only">
              <span>{creatorName}</span>
              <span>{formatDate(document.date)}</span>
              <span>{smallColumn}</span>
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
            {formatDate(document.date)}
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">{smallColumn}</span>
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
              <small>Total</small>
              {amount}
            </div>
            <div className="pvl-card-meta">
              <span>
                <CalendarIcon size={12} />
                {formatDate(document.date)}
              </span>
              {approval.hasDueDate ? (
                <span>
                  Due <DueDate dueDate={document.dueDate} />
                </span>
              ) : (
                document.type && <span>{document.type}</span>
              )}
            </div>
          </div>
        </>
      )
    }

    return (
      <li
        key={document.number}
        className={cardClassName}
        {...pressHandlers(document.number)}
        onContextMenu={(event) => {
          // Menu bawaan browser saat ditekan lama hanya dimatikan di HP (tempat tekan lama dipakai).
          if (!selectsWithCheckboxes) event.preventDefault()
        }}
        onClick={() => clickCard(document)}
      >
        {cardContent}
      </li>
    )
  })

  if (layout === 'stacked') return <ul className={listClassName}>{items}</ul>

  return (
    <div className="pvl-rows">
      <FinanceRowsHeader approval={approval} />
      <ul className={listClassName}>{items}</ul>
    </div>
  )
}

/** Judul kolom tabel ringkas (layar lebar). Kolomnya sama dengan isi tiap baris. */
function FinanceRowsHeader({ approval }: { approval: FinanceApprovalDefinition }) {
  return (
    <div className="pvl-rows-header" aria-hidden="true">
      <span />
      <span>{approval.documentName}</span>
      <span className="pvl-rows-wide-only">Created by</span>
      <span className="pvl-rows-wide-only">{approval.dateLabel}</span>
      <span className="pvl-rows-wide-only">{approval.hasDueDate ? 'Due date' : approval.typeLabel}</span>
      <span className="is-right">Total</span>
      <span className="is-center">Waiting</span>
      <span />
    </div>
  )
}

/** Kerangka saat daftar pertama kali dimuat, mengikuti bentuk daftarnya. */
export function FinanceQueueRowsSkeleton({
  approval,
  layout,
}: {
  approval: FinanceApprovalDefinition
  layout: FinanceRowLayout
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
      <FinanceRowsHeader approval={approval} />
      {placeholders}
    </div>
  )
}
