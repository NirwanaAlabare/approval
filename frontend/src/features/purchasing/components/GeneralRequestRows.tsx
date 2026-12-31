import type { ReactNode } from 'react'

import { CalendarIcon, CheckIcon, ChevronRightIcon } from '@/components/icons'
import { formatDate, pluralize, useLongPressSelection } from '@/features/approval'

import {
  getNeededDateUrgency,
  getRequesterInitial,
  getStatusLabel,
  getStatusTone,
  mergeRequestItems,
  sumEstimatedTotals,
  type StatusTone,
} from '../generalRequests'
import type { GeneralRequest, GeneralRequestTab } from '../types'
import { CurrencyTotalLines } from './FtrParts'

/**
 * "stacked" = tiap request satu kartu dengan isi bertumpuk (HP, layar sempit);
 * "row" = semua request dalam satu kartu berbentuk tabel ringkas, satu baris per request (layar lebar).
 */
export type GeneralRequestRowLayout = 'stacked' | 'row'

interface GeneralRequestRowsProperties {
  requests: GeneralRequest[]
  tab: GeneralRequestTab
  selectedIds: number[]
  /** true kalau ada request yang dipilih. */
  isSelecting: boolean
  /**
   * true (tablet, PC): kotak centang kecil untuk request yang bisa diputuskan, dan klik baris selalu membuka detail.
   * false (HP): kotak inisial pemohon; selama memilih, ketuk kartu memilih/melepas.
   */
  selectsWithCheckboxes: boolean
  layout: GeneralRequestRowLayout
  onToggleSelection: (id: number) => void
  /** Dipanggil saat kartu ditekan lama (layar sentuh): request itu ikut dipilih. */
  onSelect: (id: number) => void
  onOpen: (request: GeneralRequest) => void
}

/** Kelas warna label status: sama dengan label status di Marketing. */
const STATUS_BADGE_CLASSES: Record<StatusTone, string> = {
  approved: 'pvl-card-age mkt-status-badge is-approved',
  waiting: 'pvl-card-age is-aging',
  rejected: 'pvl-card-age mkt-status-badge is-cancel',
  cancelled: 'pvl-card-age mkt-status-badge',
}

/** Garis warna di kiri kartu. */
const STATUS_STRIPE_CLASSES: Record<StatusTone, string> = {
  approved: 'is-fresh',
  waiting: 'is-aging',
  rejected: 'is-late',
  cancelled: '',
}

/**
 * Label di kanan baris: untuk request yang menunggu keputusan user ini, tanggal dibutuhkan (merah kalau sudah lewat,
 * oranye kalau hari ini sampai 3 hari lagi, sama dengan NDS); untuk yang lain, statusnya.
 */
export function GeneralRequestBadge({ request }: { request: GeneralRequest }) {
  if (!request.canDecide) {
    return <span className={STATUS_BADGE_CLASSES[getStatusTone(request)]}>{getStatusLabel(request)}</span>
  }

  const urgency = getNeededDateUrgency(request)
  if (urgency) {
    return (
      <span className={urgency.level === 'overdue' ? 'pvl-card-age is-overdue' : 'pvl-card-age is-aging'}>
        {urgency.text}
      </span>
    )
  }
  return (
    <span className="pvl-card-age is-fresh">
      {request.neededDate ? `Needed ${formatDate(request.neededDate)}` : 'No needed date'}
    </span>
  )
}

/** Garis warna kartu, mengikuti label di kanannya. */
function getStripeClass(request: GeneralRequest) {
  if (!request.canDecide) return STATUS_STRIPE_CLASSES[getStatusTone(request)]
  const urgency = getNeededDateUrgency(request)
  if (!urgency) return 'is-fresh'
  return urgency.level === 'overdue' ? 'is-late' : 'is-aging'
}

/** Departemen dan nama barang dalam satu baris, seperti kartu request di NDS. */
function describe(request: GeneralRequest) {
  const itemNames = mergeRequestItems(request.items).map((item) => item.name)
  return [request.department, itemNames.join(', ')].filter(Boolean).join(' · ')
}

/** Total perkiraan, atau keterangan kalau harga belum diisi (sama dengan NDS). */
function EstimatedTotal({ request }: { request: GeneralRequest }) {
  const totals = sumEstimatedTotals(request.items)
  if (totals.length === 0) return <span className="gr-no-price">No price yet</span>
  return <CurrencyTotalLines totals={totals} />
}

/**
 * Daftar General Request dengan bentuk dan perilaku yang sama dengan daftar FTR: klik untuk membuka detail; untuk
 * memilih beberapa (hanya yang menunggu keputusan user ini), di HP tekan lama kartunya, di tablet dan PC centang
 * kotak di kirinya.
 */
export function GeneralRequestRows({
  requests,
  tab,
  selectedIds,
  isSelecting,
  selectsWithCheckboxes,
  layout,
  onToggleSelection,
  onSelect,
  onOpen,
}: GeneralRequestRowsProperties) {
  // Tekan lama hanya untuk layar sentuh; dengan mouse pakai kotak centang.
  const { pressHandlers, clickFollowsLongPress, clickCheckbox } = useLongPressSelection(onSelect)

  function clickCard(request: GeneralRequest) {
    if (clickFollowsLongPress()) return
    if (isSelecting && !selectsWithCheckboxes && request.canDecide) onToggleSelection(request.id)
    else onOpen(request)
  }

  const listClassName = [
    'pvl-cards',
    `is-${layout}`,
    isSelecting && 'is-selecting',
    selectsWithCheckboxes && 'shows-checkboxes',
  ]
    .filter(Boolean)
    .join(' ')

  const items = requests.map((request) => {
    const isSelected = selectedIds.includes(request.id)
    const cardClassName = ['pvl-card', isSelected && 'is-selected', getStripeClass(request)].filter(Boolean).join(' ')
    const initial = getRequesterInitial(request)
    const description = describe(request)
    const itemCount = pluralize(mergeRequestItems(request.items).length, 'item')

    // Hanya request yang masih menunggu keputusan user ini yang bisa dipilih (sama dengan kotak centang NDS).
    const checkbox = request.canDecide ? (
      <label className="pvl-card-check" onClick={clickCheckbox}>
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelection(request.id)}
          aria-label={`Select ${request.number}`}
        />
        {selectsWithCheckboxes ? (
          <span className="pvl-checkbox" aria-hidden="true">
            {isSelected && <CheckIcon size={13} />}
          </span>
        ) : (
          // HP: kotak inisial pemohon yang berubah jadi tanda centang saat dipilih.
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

    // Tombol ini supaya request bisa dibuka dengan keyboard; kliknya diteruskan ke kartu.
    const numberButton = (
      <button type="button" className="pvl-card-number">
        {request.number}
      </button>
    )

    const notes = request.notes && <p className="pvl-card-description mkt-row-note">Note: {request.notes}</p>

    let cardContent: ReactNode
    if (layout === 'row') {
      cardContent = (
        <>
          {checkbox}
          <div className="pvl-card-title">
            {numberButton}
            {/* Layar yang belum cukup lebar untuk semua kolom: pemohon, tanggal dan jumlah barang di sini. */}
            <span className="pvl-row-inline-meta pvl-rows-narrow-only">
              <span>{request.requester}</span>
              <span>{formatDate(request.date)}</span>
              <span>{itemCount}</span>
            </span>
            {description && <p className="pvl-card-description">{description}</p>}
            {notes}
          </div>
          <span className="pvl-row-creator pvl-rows-wide-only">
            <span className="pvl-row-avatar" aria-hidden="true">
              {initial}
            </span>
            <span>{request.requester}</span>
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">
            <CalendarIcon size={13} />
            {formatDate(request.date)}
          </span>
          <span className="pvl-row-text pvl-rows-wide-only">{mergeRequestItems(request.items).length}</span>
          <span className="pvl-row-amount">
            <EstimatedTotal request={request} />
          </span>
          <span className="pvl-row-age">
            <GeneralRequestBadge request={request} />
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
              {numberButton}
              <span>Requested by {request.requester}</span>
            </div>
            <GeneralRequestBadge request={request} />
          </div>

          {description && <p className="pvl-card-description">{description}</p>}
          {notes}

          <div className="pvl-card-box">
            <div className="pvl-card-amount">
              <small>Estimated total</small>
              <EstimatedTotal request={request} />
            </div>
            <div className="pvl-card-meta">
              <span>
                <CalendarIcon size={12} />
                {formatDate(request.date)}
              </span>
              <span>{itemCount}</span>
            </div>
          </div>
        </>
      )
    }

    return (
      <li
        key={request.id}
        className={cardClassName}
        {...(request.canDecide ? pressHandlers(request.id) : {})}
        onContextMenu={(event) => {
          // Menu bawaan browser saat ditekan lama hanya dimatikan di HP (tempat tekan lama dipakai).
          if (!selectsWithCheckboxes && request.canDecide) event.preventDefault()
        }}
        onClick={() => clickCard(request)}
      >
        {cardContent}
      </li>
    )
  })

  if (layout === 'stacked') return <ul className={listClassName}>{items}</ul>

  return (
    <div className="pvl-rows">
      <GeneralRequestRowsHeader tab={tab} />
      <ul className={listClassName}>{items}</ul>
    </div>
  )
}

/** Judul kolom tabel ringkas (layar lebar). Kolomnya sama dengan isi tiap baris. */
function GeneralRequestRowsHeader({ tab }: { tab: GeneralRequestTab }) {
  return (
    <div className="pvl-rows-header" aria-hidden="true">
      <span />
      <span>Request</span>
      <span className="pvl-rows-wide-only">Requester</span>
      <span className="pvl-rows-wide-only">Request date</span>
      <span className="pvl-rows-wide-only">Items</span>
      <span className="is-right">Estimated total</span>
      <span className="is-center">{tab === 'waiting' ? 'Needed' : 'Status'}</span>
      <span />
    </div>
  )
}

/** Kerangka saat daftar pertama kali dimuat, mengikuti bentuk daftarnya. */
export function GeneralRequestRowsSkeleton({ layout }: { layout: GeneralRequestRowLayout }) {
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
      <GeneralRequestRowsHeader tab="waiting" />
      {placeholders}
    </div>
  )
}
