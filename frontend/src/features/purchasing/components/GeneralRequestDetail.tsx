import { useEffect, useRef } from 'react'

import { BackButton, StickyBackButton } from '@/components/BackLink'
import { CalendarIcon, CheckIcon, ClockIcon, PackageIcon, XIcon } from '@/components/icons'
import { formatAmount, formatDate, formatDateTime, formatWaitingTime } from '@/features/approval'
import { useStuckClass } from '@/lib/useStuckClass'

import {
  getNeededDateUrgency,
  getRequesterInitial,
  getStatusLabel,
  formatQuantity,
  getStatusTone,
  mergeRequestItems,
  sumEstimatedTotals,
  type StatusTone,
} from '../generalRequests'
import type { GeneralRequest, GeneralRequestAction, MergedRequestItem } from '../types'
import { CurrencyTotalLines } from './FtrParts'
import { GeneralRequestBadge } from './GeneralRequestRows'

/** "drawer" = panel dari kanan di atas daftar (tablet, PC); "page" = halaman penuh pengganti daftar (HP). */
export type GeneralRequestDetailPresentation = 'drawer' | 'page'

interface GeneralRequestDetailProperties {
  request: GeneralRequest
  presentation: GeneralRequestDetailPresentation
  /** true saat dialog konfirmasi sedang terbuka di atas detail ini (Escape jangan menutup detail). */
  isCoveredByDialog: boolean
  onRequestAction: (action: GeneralRequestAction) => void
  onClose: () => void
}

/** Warna status di header navy: kuning (bawaan) = menunggu. */
const STATUS_PILL_CLASSES: Record<StatusTone, string> = {
  approved: 'mkt-status-pill is-approved',
  waiting: '',
  rejected: 'mkt-status-pill is-cancel',
  cancelled: 'gr-status-pill is-muted',
}

/** "1 of 2 approved", seperti "Approval 1/2" di kartu NDS. */
function describeApprovalProgress(request: GeneralRequest) {
  const approvedCount = request.approvers.filter((approver) => approver.approvedAt).length
  return `${approvedCount} of ${request.approvers.length} approved`
}

/**
 * Detail satu General Request, isinya sama dengan kartu yang dibuka di halaman approval NDS: catatan pemohon, tabel
 * barang (barang yang sama dari beberapa sub dept digabung), total perkiraan, dan status tiap approver. Tombol Reject
 * dan Approve hanya ada kalau request ini masih menunggu keputusan user ini. Di tablet dan PC tampil sebagai panel
 * dari kanan; di HP sebagai halaman penuh. Tombol Escape menutup detail. Pasang dengan `key={id}`.
 */
export function GeneralRequestDetail({
  request,
  presentation,
  isCoveredByDialog,
  onRequestAction,
  onClose,
}: GeneralRequestDetailProperties) {
  const drawerElement = useRef<HTMLElement>(null)
  // Di HP judul tabel menempel di bawah navbar; saat menempel tombol Back kecil muncul di kirinya.
  const toolbarElement = useRef<HTMLDivElement>(null)
  useStuckClass(toolbarElement)

  useEffect(() => {
    if (isCoveredByDialog) return

    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isCoveredByDialog, onClose])

  // Selama panel terbuka, daftar di belakangnya tidak ikut tergulung, dan fokus keyboard pindah ke panel.
  useEffect(() => {
    if (presentation !== 'drawer') return

    const previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    drawerElement.current?.focus({ preventScroll: true })
    return () => {
      document.body.style.overflow = previousBodyOverflow
    }
  }, [presentation])

  const items = mergeRequestItems(request.items)
  const totals = sumEstimatedTotals(items)
  const statusLabel = getStatusLabel(request)
  const statusPillClass = STATUS_PILL_CLASSES[getStatusTone(request)]
  const urgency = getNeededDateUrgency(request)
  const neededDate = (
    <>
      {formatDate(request.neededDate)}
      {urgency && <span className={urgency.level === 'overdue' ? 'is-late' : 'is-soon'}> · {urgency.text}</span>}
    </>
  )

  const detailBody = (
    <>
      <div ref={toolbarElement} className="pvl-detail-toolbar ftr-detail-toolbar">
        {presentation === 'page' && <StickyBackButton onClick={onClose} />}
        <h3 className="ftr-lines-title">
          Items
          <span className="count-pill">{items.length}</span>
        </h3>
      </div>

      {request.notes && (
        <p className="gr-note">
          <b>Note from the requester</b>
          {request.notes}
        </p>
      )}

      <GeneralRequestItemsTable items={items} />

      <div className="gr-items-total">
        <span>Estimated total</span>
        {totals.length > 0 ? (
          <span className="fact-amounts">
            <CurrencyTotalLines totals={totals} />
          </span>
        ) : (
          <span className="gr-no-price">The requester has not filled in prices yet</span>
        )}
      </div>

      <GeneralRequestApprovers request={request} />
    </>
  )

  if (presentation === 'drawer') {
    return (
      <div className="drawer-backdrop" onMouseDown={onClose}>
        <aside
          ref={drawerElement}
          className="drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gr-drawer-title"
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="drawer-header">
            <div className="drawer-title-row">
              <div>
                <span className="hero-kicker">
                  <PackageIcon size={14} />
                  General Request
                </span>
                <h2 id="gr-drawer-title">{request.number}</h2>
              </div>
              <span className={`status-pill ${statusPillClass}`}>{statusLabel}</span>
              <span className="spacer" />
              <button type="button" className="icon-button is-glass" onClick={onClose} aria-label="Close details">
                <XIcon />
              </button>
            </div>

            <dl className="drawer-facts">
              <div className="is-wide">
                <dt>Department</dt>
                <dd>{request.department}</dd>
              </div>
              <div>
                <dt>Requester</dt>
                <dd>
                  {request.requester}
                  {request.requesterUsername && <small className="fact-subline">{request.requesterUsername}</small>}
                </dd>
              </div>
              <div>
                <dt>Request date</dt>
                <dd>
                  {formatDate(request.date)}
                  {request.canDecide && (
                    <small className="fact-subline">Waiting {formatWaitingTime(request.updatedAt)}</small>
                  )}
                </dd>
              </div>
              <div>
                <dt>Needed</dt>
                <dd>{neededDate}</dd>
              </div>
              <div>
                <dt>Approval</dt>
                <dd>{describeApprovalProgress(request)}</dd>
              </div>
              <div className="fact-total">
                <dt>Estimated total</dt>
                <dd className="fact-amounts">
                  {totals.length > 0 ? (
                    <CurrencyTotalLines totals={totals} />
                  ) : (
                    <span className="is-faded">No price</span>
                  )}
                </dd>
              </div>
            </dl>
          </header>

          <div className="drawer-body">{detailBody}</div>

          <footer className="drawer-footer">
            <span className="drawer-footer-hint">
              Press <kbd>Esc</kbd> to close
            </span>
            <span className="spacer" />
            {request.canDecide ? (
              <>
                <button type="button" className="button button-danger-soft" onClick={() => onRequestAction('reject')}>
                  <XIcon size={16} />
                  Reject request
                </button>
                <button type="button" className="button button-approve" onClick={() => onRequestAction('approve')}>
                  <CheckIcon size={16} />
                  Approve request
                </button>
              </>
            ) : (
              <span className="drawer-footer-hint">{statusLabel}</span>
            )}
          </footer>
        </aside>
      </div>
    )
  }

  return (
    <section className="pvl-detail-page" aria-labelledby="gr-detail-title">
      <BackButton onClick={onClose} />

      <header className="pvl-detail-card">
        <div className="pvl-detail-head">
          <span className="pvl-detail-avatar" aria-hidden="true">
            {getRequesterInitial(request)}
          </span>
          <div className="pvl-detail-heading">
            <h1 id="gr-detail-title">{request.number}</h1>
            <div className="pvl-detail-tags">
              <span className={`pvl-detail-status ${statusPillClass}`}>{statusLabel}</span>
              {request.canDecide && <GeneralRequestBadge request={request} />}
            </div>
          </div>
        </div>

        <p className="pvl-detail-description">{request.department}</p>

        <div className="pvl-detail-total">
          <div>
            <small>Estimated total</small>
            {totals.length > 0 ? <CurrencyTotalLines totals={totals} /> : <b className="gr-no-price">No price yet</b>}
          </div>
          <div className="is-right">
            <small>Items</small>
            <b>{items.length}</b>
          </div>
        </div>

        <div className="pvl-detail-sub">
          <span>
            <CalendarIcon size={12} />
            {formatDate(request.date)}
          </span>
          <span>Requested by {request.requester}</span>
        </div>

        <div className="pvl-detail-sub">
          <span className={urgency?.level === 'overdue' ? 'is-late' : undefined}>
            <ClockIcon size={12} />
            Needed {formatDate(request.neededDate)}
          </span>
          <span>{describeApprovalProgress(request)}</span>
        </div>
      </header>

      <div className="pvl-detail-body">{detailBody}</div>

      {request.canDecide && (
        <footer className="pvl-detail-actions">
          <button type="button" className="approval-action-button is-cancel" onClick={() => onRequestAction('reject')}>
            Reject
          </button>
          <button
            type="button"
            className="approval-action-button is-approve"
            onClick={() => onRequestAction('approve')}
          >
            Approve
          </button>
        </footer>
      )}
    </section>
  )
}

/**
 * Barang di dalam request, kolomnya sama dengan tabel di halaman approval NDS: Barang (kode dan catatan di bawahnya),
 * Sub Dept (dengan qty per sub dept kalau digabung), Tgl Butuh, Qty, lalu Harga dan Subtotal kalau ada barang yang
 * berharga. Di tablet sub dept dan tanggal pindah ke bawah nama barang; di HP tiap barang jadi kartu.
 */
function GeneralRequestItemsTable({ items }: { items: MergedRequestItem[] }) {
  const hasPrices = items.some((item) => item.price !== null)

  return (
    <div className="table-wrapper is-card">
      <table className="data-table is-compact ftr-line-table gr-item-table">
        <thead>
          <tr>
            <th>Item</th>
            <th className="gr-column-sub">Sub dept</th>
            <th className="gr-column-needed">Needed</th>
            <th className="column-number">Qty</th>
            {hasPrices && (
              <>
                <th className="column-number">Price</th>
                <th className="column-number">Subtotal</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            // Tablet dan HP: sub dept (tanpa "-" kalau kosong) dan tanggal butuh di bawah nama barang.
            const subDepartments = item.parts
              .map((part) =>
                item.parts.length > 1 ? `${part.subDepartment} · ${formatQuantity(part.qty)}` : part.subDepartment,
              )
              .filter((text) => text !== '-')
              .join(', ')
            const placeAndDate = [subDepartments, `Needed ${formatDate(item.neededDate)}`].filter(Boolean).join(' · ')
            return (
              <tr key={item.id}>
                <td className="column-po">
                  <b>{item.name}</b>
                  {item.code && <span className="cell-subtext gr-item-code">{item.code}</span>}
                  <span className="cell-subtext ftr-card-only">{placeAndDate}</span>
                  {item.notes && <span className="cell-subtext gr-item-note">{item.notes}</span>}
                </td>
                <td className="gr-column-sub">
                  {item.parts.map((part, index) => (
                    <span key={index} className="gr-sub-part">
                      {part.subDepartment}
                      {item.parts.length > 1 && <b> · {formatQuantity(part.qty)}</b>}
                    </span>
                  ))}
                </td>
                <td className="gr-column-needed nowrap">{formatDate(item.neededDate)}</td>
                <td className="column-number nowrap" data-label="Qty">
                  <span className="ftr-amount">
                    <b>{formatQuantity(item.qty)}</b> {item.unit}
                  </span>
                </td>
                {hasPrices && (
                  <>
                    <td className="column-number nowrap" data-label="Price">
                      <span className="ftr-amount">
                        {item.price !== null ? `${item.currency ?? ''} ${formatAmount(item.price)}`.trim() : '-'}
                      </span>
                    </td>
                    <td className="column-number nowrap" data-label="Subtotal">
                      <b className="amount ftr-amount">
                        {item.price !== null
                          ? `${item.currency ?? ''} ${formatAmount(item.qty * item.price)}`.trim()
                          : '-'}
                      </b>
                    </td>
                  </>
                )}
              </tr>
            )
          })}
          {items.length === 0 && (
            <tr>
              <td colSpan={hasPrices ? 6 : 4} className="muted">
                This request has no items.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Status tiap approver (approve bersamaan; kalau ada dua, keduanya harus setuju), sama dengan NDS: Approved dengan
 * waktunya, Waiting selama request menunggu, atau "-" kalau request sudah selesai tanpa persetujuannya.
 */
function GeneralRequestApprovers({ request }: { request: GeneralRequest }) {
  const isWaiting = request.status === 'Menunggu Approval'

  return (
    <section className="gr-approvers" aria-label="Approvers">
      <h3 className="ftr-lines-title">Approvers</h3>
      <ul>
        {request.approvers.map((approver) => {
          const state = approver.approvedAt ? 'is-approved' : isWaiting ? 'is-waiting' : 'is-closed'
          return (
            <li key={approver.slot} className={`gr-approver ${state}`}>
              <span className="gr-approver-icon" aria-hidden="true">
                {approver.approvedAt ? (
                  <CheckIcon size={15} />
                ) : isWaiting ? (
                  <ClockIcon size={15} />
                ) : (
                  <XIcon size={15} />
                )}
              </span>
              <span className="gr-approver-text">
                <b>
                  Approver {approver.slot} · {approver.name}
                  {approver.isMe && ' (you)'}
                </b>
                <small>
                  {approver.approvedAt
                    ? `Approved · ${formatDateTime(approver.approvedAt)}`
                    : isWaiting
                      ? 'Waiting'
                      : 'No decision'}
                </small>
              </span>
            </li>
          )
        })}
        {request.approvers.length === 0 && <li className="muted">No approvers</li>}
      </ul>
    </section>
  )
}
