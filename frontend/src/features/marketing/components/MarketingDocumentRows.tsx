import type { ReactNode } from 'react'

import { CalendarIcon, CheckIcon, ChevronRightIcon } from '@/components/icons'
import {
  formatDate,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  useLongPressSelection,
} from '@/features/approval'

import { MARKETING_STATUS_LABELS, type MarketingApprovalDefinition } from '../marketingApprovals'
import { formatMarketingNumber, formatPrice } from '../marketingFormatters'
import type { MarketingDocument, MarketingStatus } from '../types'

/**
 * "stacked" = tiap dokumen satu kartu (HP, layar sempit);
 * "row" = semua dokumen dalam satu kartu berbentuk tabel ringkas, satu baris per dokumen (layar lebar).
 */
export type MarketingRowLayout = 'stacked' | 'row'

interface MarketingDocumentRowsProperties {
  approval: MarketingApprovalDefinition
  /** Status tab yang tampil (tidak dipakai di menu unlock). */
  status: MarketingStatus
  /** true kalau dokumennya bisa dipilih: tab Awaiting Approval (Approve / Return / Cancel) atau menu unlock. */
  canSelect: boolean
  documents: MarketingDocument[]
  selectedIds: number[]
  /** true kalau ada dokumen yang dipilih (di halaman mana pun). */
  isSelecting: boolean
  /** true (tablet, PC): kotak centang; false (HP): kotak inisial buyer, memilih dengan tekan lama. */
  selectsWithCheckboxes: boolean
  layout: MarketingRowLayout
  onToggleSelection: (document: MarketingDocument) => void
  onSelect: (document: MarketingDocument) => void
  onOpen: (document: MarketingDocument) => void
}

/** Keterangan di bawah nomor: worksheet (BOM), brand dan style, seperti kolom di Approval Center NDS. */
function describe(approval: MarketingApprovalDefinition, document: MarketingDocument): string {
  const parts = approval.isBom ? [document.worksheet, document.brand, document.style] : [document.brand, document.style]
  return parts.filter(Boolean).join(' · ')
}

/**
 * Daftar Costing / BOM dengan tampilan antrean Finance. Klik untuk membuka detail. Di tab Awaiting Approval beberapa
 * dokumen bisa dipilih: di HP tekan lama kartunya, di tablet dan PC centang kotak di kirinya. Garis di kiri menurut
 * lama menunggu (hanya Awaiting Approval); tab lain menampilkan statusnya. Di menu unlock lama menunggu dihitung dari
 * waktu request unlock, dan alasan serta peminta tampil di bawah nomornya.
 */
export function MarketingDocumentRows({
  approval,
  status,
  canSelect,
  documents,
  selectedIds,
  isSelecting,
  selectsWithCheckboxes,
  layout,
  onToggleSelection,
  onSelect,
  onOpen,
}: MarketingDocumentRowsProperties) {
  const { pressHandlers, clickFollowsLongPress, clickCheckbox } = useLongPressSelection(onSelect)

  function clickCard(document: MarketingDocument) {
    if (clickFollowsLongPress()) return
    if (isSelecting && !selectsWithCheckboxes && canSelect) onToggleSelection(document)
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
    const isSelected = selectedIds.includes(document.id)
    // Menunggu approval sejak terakhir disimpan; di menu unlock sejak request unlock.
    const waitingSince = approval.isUnlock ? document.unlockRequestedAt : document.waitingSince
    const waitingSeverity = getWaitingSeverity(waitingSince)
    const isLate = waitingSeverity === 'overdue'
    const cardClassName = [
      'pvl-card',
      isSelected && 'is-selected',
      canSelect && (isLate ? 'is-late' : `is-${waitingSeverity}`),
    ]
      .filter(Boolean)
      .join(' ')
    const buyerName = document.buyer || '-'
    const buyerInitial = (document.buyer?.[0] ?? '?').toUpperCase()
    const description = describe(approval, document)
    const hasNote = (document.status === 'return' || document.status === 'cancel') && document.note

    const descriptionLines = (
      <>
        {description && <p className="pvl-card-description">{description}</p>}
        {hasNote && (
          <p className="pvl-card-description mkt-row-note">
            <b>Note:</b> {document.note}
          </p>
        )}
        {approval.isUnlock && (
          <p className="pvl-card-description mkt-row-note is-unlock">
            <b>Reason:</b> {document.unlockReason || '-'}
            {document.unlockRequestedBy && <span> · asked by {document.unlockRequestedBy}</span>}
          </p>
        )}
      </>
    )

    const checkbox = canSelect ? (
      <label className="pvl-card-check" onClick={clickCheckbox}>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelection(document)}
          aria-label={`Select ${document.number}`}
        />
        {selectsWithCheckboxes ? (
          <span className="pvl-checkbox" aria-hidden="true">
            {isSelected && <CheckIcon size={13} />}
          </span>
        ) : (
          <span className="pvl-card-avatar" aria-hidden="true">
            {isSelected ? <CheckIcon size={20} /> : buyerInitial}
          </span>
        )}
      </label>
    ) : selectsWithCheckboxes ? (
      <span aria-hidden="true" />
    ) : (
      <span className="pvl-card-check">
        <span className="pvl-card-avatar" aria-hidden="true">
          {buyerInitial}
        </span>
      </span>
    )

    // Tombol ini supaya dokumen bisa dibuka dengan keyboard; kliknya diteruskan ke kartu.
    const numberButton = (
      <button type="button" className="pvl-card-number">
        {document.number}
      </button>
    )

    const stateBadge =
      approval.isUnlock || document.status === 'awaiting' ? (
        <span className={`pvl-card-age is-${waitingSeverity}`}>
          {isLate ? `Late · ${getWaitingDays(waitingSince)}d` : formatWaitingTime(waitingSince)}
        </span>
      ) : (
        <span className={`pvl-card-age mkt-status-badge is-${document.status}`}>
          {MARKETING_STATUS_LABELS[document.status]}
          {document.unlockPending && ' · unlock asked'}
        </span>
      )

    const confirmPrice = (
      <span className="amount-line">
        {document.currency && <span className="currency-code">{document.currency}</span>}
        <b className="amount">{formatPrice(document.confirmPrice, document.currency)}</b>
      </span>
    )
    const qty = document.qty === null ? '-' : formatMarketingNumber(document.qty)

    let cardContent: ReactNode
    if (layout === 'row') {
      cardContent = (
        <>
          {checkbox}
          <div className="pvl-card-title">
            {numberButton}
            {/* Layar yang belum cukup lebar untuk semua kolom: buyer, due date dan qty di sini. */}
            <span className="pvl-row-inline-meta pvl-rows-narrow-only">
              <span>{buyerName}</span>
              <span>Due {formatDate(document.dueDate)}</span>
              <span>Qty {qty}</span>
            </span>
            {descriptionLines}
          </div>
          <span className="pvl-row-creator pvl-rows-wide-only">
            <span className="pvl-row-avatar" aria-hidden="true">
              {buyerInitial}
            </span>
            <span>{buyerName}</span>
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">
            <CalendarIcon size={13} />
            {formatDate(document.dueDate)}
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">{qty}</span>
          <span className="pvl-row-amount">{confirmPrice}</span>
          <span className="pvl-row-age">{stateBadge}</span>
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
              <span>{buyerName}</span>
            </div>
            {stateBadge}
          </div>

          {descriptionLines}

          <div className="pvl-card-box">
            <div className="pvl-card-amount">
              <small>Confirm price</small>
              {confirmPrice}
            </div>
            <div className="pvl-card-meta">
              <span>
                <CalendarIcon size={12} />
                {document.dueDate ? `Due ${formatDate(document.dueDate)}` : 'No due date'}
              </span>
              <span>Qty {qty}</span>
            </div>
          </div>
        </>
      )
    }

    return (
      <li
        key={document.id}
        className={cardClassName}
        {...(canSelect ? pressHandlers(document) : {})}
        onContextMenu={(event) => {
          // Menu bawaan browser saat ditekan lama hanya dimatikan di HP (tempat tekan lama dipakai).
          if (!selectsWithCheckboxes && canSelect) event.preventDefault()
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
      <MarketingRowsHeader approval={approval} status={status} />
      <ul className={listClassName}>{items}</ul>
    </div>
  )
}

/** Judul kolom tabel ringkas (layar lebar). Kolomnya sama dengan isi tiap baris. */
function MarketingRowsHeader({ approval, status }: { approval: MarketingApprovalDefinition; status: MarketingStatus }) {
  return (
    <div className="pvl-rows-header" aria-hidden="true">
      <span />
      <span>{approval.documentName}</span>
      <span className="pvl-rows-wide-only">Buyer</span>
      <span className="pvl-rows-wide-only">Due date</span>
      <span className="pvl-rows-wide-only">Qty</span>
      <span className="is-right">Confirm price</span>
      <span className="is-center">{approval.isUnlock || status === 'awaiting' ? 'Waiting' : 'Status'}</span>
      <span />
    </div>
  )
}

/** Kerangka saat daftar dimuat, mengikuti bentuk daftarnya. */
export function MarketingDocumentRowsSkeleton({
  approval,
  status,
  layout,
}: {
  approval: MarketingApprovalDefinition
  status: MarketingStatus
  layout: MarketingRowLayout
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
      <MarketingRowsHeader approval={approval} status={status} />
      {placeholders}
    </div>
  )
}
