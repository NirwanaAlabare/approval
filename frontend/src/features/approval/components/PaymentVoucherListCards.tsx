import type { ReactNode } from 'react'

import { CalendarIcon, CheckIcon, ChevronRightIcon, WalletIcon } from '@/components/icons'

import { useApprovalQueueDefinition } from '../approvalQueues'
import {
  formatDate,
  formatPayingAccount,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  pluralize,
} from '../formatters'
import { useLongPressSelection } from '../hooks/useLongPressSelection'
import type { PaymentVoucherList } from '../types'
import { CurrencyTotalLines } from './PaymentVoucherListParts'

/**
 * "stacked" = tiap dokumen satu kartu dengan isi bertumpuk (HP, layar sempit);
 * "row" = semua dokumen dalam satu kartu berbentuk tabel ringkas, satu baris per dokumen (layar lebar).
 */
export type PaymentVoucherListCardLayout = 'stacked' | 'row'

interface PaymentVoucherListCardsProperties {
  paymentVoucherLists: PaymentVoucherList[]
  selectedPlNumbers: string[]
  /** true kalau ada dokumen yang dipilih (di halaman mana pun). */
  isSelecting: boolean
  /**
   * true (tablet, PC): kotak centang kecil selalu tampil, dan klik kartu selalu membuka detail.
   * false (HP): kotak inisial pembuat; selama memilih, ketuk kartu memilih/melepas.
   */
  selectsWithCheckboxes: boolean
  layout: PaymentVoucherListCardLayout
  onToggleSelection: (plNumber: string) => void
  /** Dipanggil saat kartu ditekan lama (layar sentuh): dokumen itu ikut dipilih. */
  onSelect: (plNumber: string) => void
  onOpen: (paymentVoucherList: PaymentVoucherList) => void
}

/**
 * Daftar dokumen (PVL atau Payment List). Klik untuk membuka detail. Untuk memilih beberapa: di HP tekan lama
 * kartunya, di tablet dan PC centang kotak di kirinya. Payment List menampilkan rekening pembayarnya.
 */
export function PaymentVoucherListCards({
  paymentVoucherLists,
  selectedPlNumbers,
  isSelecting,
  selectsWithCheckboxes,
  layout,
  onToggleSelection,
  onSelect,
  onOpen,
}: PaymentVoucherListCardsProperties) {
  // Tekan lama hanya untuk layar sentuh; dengan mouse pakai kotak centang.
  const { pressHandlers, clickFollowsLongPress, clickCheckbox } = useLongPressSelection(onSelect)

  function clickCard(paymentVoucherList: PaymentVoucherList) {
    if (clickFollowsLongPress()) return
    if (isSelecting && !selectsWithCheckboxes) onToggleSelection(paymentVoucherList.plNumber)
    else onOpen(paymentVoucherList)
  }

  const listClassName = [
    'pvl-cards',
    `is-${layout}`,
    isSelecting && 'is-selecting',
    selectsWithCheckboxes && 'shows-checkboxes',
  ]
    .filter(Boolean)
    .join(' ')

  const items = paymentVoucherLists.map((list) => {
    const isSelected = selectedPlNumbers.includes(list.plNumber)
    const waitingSeverity = getWaitingSeverity(list.waitingSince)
    const isLate = waitingSeverity === 'overdue'
    // Garis di kiri kartu, warnanya sama dengan label lama menunggu: is-fresh (hijau), is-aging (kuning),
    // is-late (merah).
    const cardClassName = ['pvl-card', isSelected && 'is-selected', isLate ? 'is-late' : `is-${waitingSeverity}`]
      .filter(Boolean)
      .join(' ')
    const creatorName = list.createdBy || '-'
    const creatorInitial = (list.createdBy[0] ?? '?').toUpperCase()
    // Payment List: rekening pembayar di depan keterangan, dalam satu baris yang sama.
    const description = (list.payingAccount || list.description) && (
      <p className="pvl-card-description">
        {list.payingAccount && (
          <span className="pvl-card-account">
            <WalletIcon size={12} />
            {formatPayingAccount(list.payingAccount)}
          </span>
        )}
        {list.payingAccount && list.description && ' · '}
        {list.description}
      </p>
    )

    const checkbox = (
      <label className="pvl-card-check" onClick={clickCheckbox}>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelection(list.plNumber)}
          aria-label={`Select ${list.plNumber}`}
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
    const plNumberButton = (
      <button type="button" className="pvl-card-number">
        {list.plNumber}
      </button>
    )

    const waitingBadge = (
      <span className={`pvl-card-age is-${waitingSeverity}`}>
        {isLate ? `Late · ${getWaitingDays(list.waitingSince)}d` : formatWaitingTime(list.waitingSince)}
      </span>
    )

    let cardContent: ReactNode
    if (layout === 'row') {
      cardContent = (
        <>
          {checkbox}
          <div className="pvl-card-title">
            {plNumberButton}
            {/* Layar yang belum cukup lebar untuk semua kolom: pembuat, tanggal dan jumlah voucher di sini. */}
            <span className="pvl-row-inline-meta pvl-rows-narrow-only">
              <span>{creatorName}</span>
              <span>{formatDate(list.plDate)}</span>
              <span>{pluralize(list.paymentVoucherCount, 'voucher')}</span>
            </span>
            {description}
          </div>
          <span className="pvl-row-creator pvl-rows-wide-only">
            <span className="pvl-row-avatar" aria-hidden="true">
              {creatorInitial}
            </span>
            <span>{creatorName}</span>
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">
            <CalendarIcon size={13} />
            {formatDate(list.plDate)}
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">{list.paymentVoucherCount}</span>
          <span className="pvl-row-amount">
            <CurrencyTotalLines totals={list.totals} />
          </span>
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
              {plNumberButton}
              <span>Created by {creatorName}</span>
            </div>
            {waitingBadge}
          </div>

          {description}

          <div className="pvl-card-box">
            <div className="pvl-card-amount">
              <small>Total amount</small>
              <CurrencyTotalLines totals={list.totals} />
            </div>
            <div className="pvl-card-meta">
              <span>
                <CalendarIcon size={12} />
                {formatDate(list.plDate)}
              </span>
              <span>{pluralize(list.paymentVoucherCount, 'voucher')}</span>
            </div>
          </div>
        </>
      )
    }

    return (
      <li
        key={list.plNumber}
        className={cardClassName}
        {...pressHandlers(list.plNumber)}
        onContextMenu={(event) => {
          // Menu bawaan browser saat ditekan lama hanya dimatikan di HP (tempat tekan lama dipakai).
          if (!selectsWithCheckboxes) event.preventDefault()
        }}
        onClick={() => clickCard(list)}
      >
        {cardContent}
      </li>
    )
  })

  if (layout === 'stacked') return <ul className={listClassName}>{items}</ul>

  return (
    <div className="pvl-rows">
      <PaymentVoucherListRowsHeader />
      <ul className={listClassName}>{items}</ul>
    </div>
  )
}

/** Judul kolom tabel ringkas (layar lebar). Kolomnya sama dengan isi tiap baris. */
function PaymentVoucherListRowsHeader() {
  const queue = useApprovalQueueDefinition()

  return (
    <div className="pvl-rows-header" aria-hidden="true">
      <span />
      <span>{queue.documentName}</span>
      <span className="pvl-rows-wide-only">Created by</span>
      <span className="pvl-rows-wide-only">{queue.shortName} date</span>
      <span className="pvl-rows-wide-only">Vouchers</span>
      <span className="is-right">Total amount</span>
      <span className="is-center">Waiting</span>
      <span />
    </div>
  )
}

/** Kerangka saat daftar pertama kali dimuat, mengikuti bentuk daftarnya. */
export function PaymentVoucherListCardsSkeleton({ layout }: { layout: PaymentVoucherListCardLayout }) {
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
      <PaymentVoucherListRowsHeader />
      {placeholders}
    </div>
  )
}
