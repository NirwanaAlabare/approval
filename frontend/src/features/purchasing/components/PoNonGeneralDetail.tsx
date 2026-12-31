import { useEffect, useRef } from 'react'

import { BackButton, StickyBackButton } from '@/components/BackLink'
import { CalendarIcon, CheckIcon, ClockIcon, FileTextIcon, UnlockIcon, XIcon } from '@/components/icons'
import { formatAmount, formatDate, formatDateTime, formatWaitingTime } from '@/features/approval'
import { useStuckClass } from '@/lib/useStuckClass'

import {
  describePaymentDays,
  describePoNonGeneral,
  describePoNonGeneralTotal,
  describeTimelineEvent,
  formatPoQuantity,
  formatPpnRate,
  getPoNonGeneralStatusLabel,
  getPoNonGeneralStatusTone,
  getPoNonGeneralSubmitterInitial,
  getPoNonGeneralTotals,
  getTimelineNote,
  getTimelineTone,
  OTHER_COST_PPN_PERCENT,
  type PoNonGeneralApprovalDefinition,
  type PoNonGeneralStatusTone,
} from '../poNonGeneral'
import type { PoGeneralStageApproval, PoNonGeneral, PoNonGeneralAction } from '../types'
import { CurrencyTotalLines } from './FtrParts'
import { PoNonGeneralBadge, PoNonGeneralTags } from './PoNonGeneralRows'

/** "drawer" = panel dari kanan di atas daftar (tablet, PC); "page" = halaman penuh pengganti daftar (HP). */
export type PoNonGeneralDetailPresentation = 'drawer' | 'page'

interface PoNonGeneralDetailProperties {
  approval: PoNonGeneralApprovalDefinition
  po: PoNonGeneral
  presentation: PoNonGeneralDetailPresentation
  /** true saat dialog konfirmasi sedang terbuka di atas detail ini (Escape jangan menutup detail). */
  isCoveredByDialog: boolean
  onRequestAction: (action: PoNonGeneralAction) => void
  onClose: () => void
}

/** Warna status di header navy: kuning (bawaan) = menunggu. */
const STATUS_PILL_CLASSES: Record<PoNonGeneralStatusTone, string> = {
  approved: 'mkt-status-pill is-approved',
  waiting: '',
  returned: 'mkt-status-pill is-cancel',
  cancelled: 'gr-status-pill is-muted',
}

/**
 * Detail satu PO Non General, isinya sama dengan detail PO NDS: jejak approval Manager dan Director, Request Unlock,
 * tabel barang (No Worksheet, Style, Item, Qty, Price Costing, Price, Amount), Other Cost, rincian total, lalu
 * timeline PO. Tombol mengikuti tab: Cancel dan Approve di Awaiting, Unlock di Unlock requests. Di tablet dan PC tampil
 * sebagai panel dari kanan; di HP sebagai halaman penuh. Tombol Escape menutup detail. Pasang dengan `key={id}`.
 */
export function PoNonGeneralDetail({
  approval,
  po,
  presentation,
  isCoveredByDialog,
  onRequestAction,
  onClose,
}: PoNonGeneralDetailProperties) {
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

  const canApproveOrCancel = po.tab === 'waiting'
  const canUnlock = po.tab === 'unlock'
  const statusLabel = getPoNonGeneralStatusLabel(po.status)
  const statusPillClass = STATUS_PILL_CLASSES[getPoNonGeneralStatusTone(po)]
  const totals = getPoNonGeneralTotals(po)
  const paymentDays = describePaymentDays(po)

  const detailBody = (
    <>
      <PoNonGeneralApprovalTrail po={po} />

      {po.unlockRequest && (
        <p className="gr-note pon-unlock-note">
          <b>Unlock request</b>
          {po.unlockRequest.reason}
          <small>
            {[
              po.unlockRequest.requestedBy,
              po.unlockRequest.requestedAt && `${formatDateTime(po.unlockRequest.requestedAt)} WIB`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </p>
      )}

      {po.notes && (
        <p className="gr-note">
          <b>PO note</b>
          {po.notes}
        </p>
      )}

      <div ref={toolbarElement} className="pvl-detail-toolbar ftr-detail-toolbar">
        {presentation === 'page' && <StickyBackButton onClick={onClose} />}
        <h3 className="ftr-lines-title">
          Items
          <span className="count-pill">{po.items.length}</span>
        </h3>
      </div>

      <PoNonGeneralItemsTable po={po} />
      {po.costs.length > 0 && <PoNonGeneralCostsTable po={po} />}
      <PoNonGeneralTotals po={po} />
      <PoNonGeneralTimeline po={po} />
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
          aria-labelledby="pon-drawer-title"
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="drawer-header">
            <div className="drawer-title-row">
              <div>
                <span className="hero-kicker">
                  <FileTextIcon size={14} />
                  PO Non General · {approval.stageName}
                </span>
                <h2 id="pon-drawer-title">
                  {po.number}
                  <PoNonGeneralTags po={po} />
                </h2>
              </div>
              <span className={`status-pill ${statusPillClass}`}>{statusLabel}</span>
              <span className="spacer" />
              <button type="button" className="icon-button is-glass" onClick={onClose} aria-label="Close details">
                <XIcon />
              </button>
            </div>

            <dl className="drawer-facts">
              <div className="is-wide">
                <dt>Supplier</dt>
                <dd>{po.supplier || '-'}</dd>
              </div>
              <div>
                <dt>Style</dt>
                <dd>{po.styles || '-'}</dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>
                  {po.type || '-'}
                  {po.commercialType && <small className="fact-subline">{po.commercialType}</small>}
                </dd>
              </div>
              <div>
                <dt>Payment term</dt>
                <dd>
                  {po.paymentTerm || '-'}
                  {paymentDays && <small className="fact-subline">{paymentDays}</small>}
                </dd>
              </div>
              <div>
                <dt>Submitted by</dt>
                <dd>
                  {po.submittedBy || '-'}
                  {po.submittedByUsername && po.submittedByUsername !== po.submittedBy && (
                    <small className="fact-subline">{po.submittedByUsername}</small>
                  )}
                </dd>
              </div>
              <div>
                <dt>PO date</dt>
                <dd>
                  {formatDate(po.date)}
                  {(canApproveOrCancel || canUnlock) && (
                    <small className="fact-subline">Waiting {formatWaitingTime(po.waitingSince)}</small>
                  )}
                </dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>{formatDate(po.expectedDate)}</dd>
              </div>
              <div className="fact-total">
                <dt>Total</dt>
                <dd className="fact-amounts">
                  <CurrencyTotalLines totals={totals} />
                  <small className="fact-subline">{describePoNonGeneralTotal(po)}</small>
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
            {canApproveOrCancel ? (
              <>
                <button type="button" className="button button-danger-soft" onClick={() => onRequestAction('cancel')}>
                  <XIcon size={16} />
                  Cancel PO
                </button>
                <button type="button" className="button button-approve" onClick={() => onRequestAction('approve')}>
                  <CheckIcon size={16} />
                  Approve PO
                </button>
              </>
            ) : canUnlock ? (
              <button type="button" className="button button-approve" onClick={() => onRequestAction('unlock')}>
                <UnlockIcon size={16} />
                Unlock PO
              </button>
            ) : (
              <span className="drawer-footer-hint">{statusLabel}</span>
            )}
          </footer>
        </aside>
      </div>
    )
  }

  return (
    <section className="pvl-detail-page" aria-labelledby="pon-detail-title">
      <BackButton onClick={onClose} />

      <header className="pvl-detail-card">
        <div className="pvl-detail-head">
          <span className="pvl-detail-avatar" aria-hidden="true">
            {getPoNonGeneralSubmitterInitial(po)}
          </span>
          <div className="pvl-detail-heading">
            <h1 id="pon-detail-title">{po.number}</h1>
            <div className="pvl-detail-tags">
              <span className={`pvl-detail-status ${statusPillClass}`}>{statusLabel}</span>
              {(canApproveOrCancel || canUnlock) && <PoNonGeneralBadge po={po} />}
              <PoNonGeneralTags po={po} />
            </div>
          </div>
        </div>

        <p className="pvl-detail-description">{describePoNonGeneral(po)}</p>

        <div className="pvl-detail-total">
          <div>
            <small>Total</small>
            <CurrencyTotalLines totals={totals} />
          </div>
          <div className="is-right">
            <small>Items</small>
            <b>{po.items.length}</b>
          </div>
        </div>

        <div className="pvl-detail-sub">
          <span>
            <CalendarIcon size={12} />
            {formatDate(po.date)}
          </span>
          <span>Submitted by {po.submittedBy || '-'}</span>
        </div>

        <div className="pvl-detail-sub">
          <span>
            <ClockIcon size={12} />
            Due {formatDate(po.expectedDate)}
          </span>
          {po.type && <span>{po.type}</span>}
          {po.ppnRate > 0 && <span>Incl. PPN {formatPpnRate(po.ppnRate)}%</span>}
        </div>

        {po.paymentTerm && (
          <div className="pvl-detail-sub">
            <span>{[po.paymentTerm, paymentDays].filter(Boolean).join(' · ')}</span>
          </div>
        )}
      </header>

      <div className="pvl-detail-body">{detailBody}</div>

      {canApproveOrCancel && (
        <footer className="pvl-detail-actions">
          <button type="button" className="approval-action-button is-cancel" onClick={() => onRequestAction('cancel')}>
            Cancel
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
      {canUnlock && (
        <footer className="pvl-detail-actions">
          <button type="button" className="approval-action-button is-approve" onClick={() => onRequestAction('unlock')}>
            Unlock
          </button>
        </footer>
      )}
    </section>
  )
}

/**
 * Jejak approval di atas tabel barang, sama dengan PO General: Manager dan Director dengan nama dan waktunya (WIB),
 * atau belum. PO yang sudah tersimpan di Signalbit diberi keterangan.
 */
function PoNonGeneralApprovalTrail({ po }: { po: PoNonGeneral }) {
  const steps: { label: string; approvedBy: PoGeneralStageApproval | null; waits: boolean }[] = [
    { label: 'Manager', approvedBy: po.manager, waits: po.status === 'awaiting_manager' },
    { label: 'Director', approvedBy: po.director, waits: po.status === 'awaiting_director' },
  ]

  return (
    <section className="gr-approvers pog-trail" aria-label="Approvals">
      <ul>
        {steps.map((step) => {
          const state = step.approvedBy ? 'is-approved' : step.waits ? 'is-waiting' : 'is-closed'
          return (
            <li key={step.label} className={`gr-approver ${state}`}>
              <span className="gr-approver-icon" aria-hidden="true">
                {step.approvedBy ? <CheckIcon size={15} /> : <ClockIcon size={15} />}
              </span>
              <span className="gr-approver-text">
                <b>
                  {step.label}
                  {step.approvedBy && ` · ${step.approvedBy.name}`}
                </b>
                <small>
                  {step.approvedBy
                    ? `Approved · ${formatDateTime(step.approvedBy.at)} WIB`
                    : step.waits
                      ? 'Waiting'
                      : 'Not yet'}
                </small>
              </span>
            </li>
          )
        })}
      </ul>
      {po.savedInSignalbit && <p className="pog-signalbit-note">Saved in Signalbit</p>}
    </section>
  )
}

/**
 * Barang di dalam PO, kolomnya sama dengan detail PO NDS: Item, No Worksheet (Style di bawahnya), Qty dan Unit, Price
 * Costing, Price, Amount. Di tablet kolom worksheet pindah ke bawah nama barang; di HP tiap barang jadi kartu.
 */
function PoNonGeneralItemsTable({ po }: { po: PoNonGeneral }) {
  const money = (amount: number) => `${po.currency} ${formatAmount(amount)}`

  return (
    <div className="table-wrapper is-card">
      <table className="data-table is-compact ftr-line-table gr-item-table pog-item-table">
        <thead>
          <tr>
            <th>Item</th>
            <th className="pog-column-request">Worksheet</th>
            <th className="column-number">Qty</th>
            <th className="column-number">Price costing</th>
            <th className="column-number">Price</th>
            <th className="column-number">Amount</th>
          </tr>
        </thead>
        <tbody>
          {po.items.map((item) => (
            <tr key={item.id}>
              <td className="column-po">
                <b>{item.name || '-'}</b>
                {item.buyer && <span className="cell-subtext">{item.buyer}</span>}
                <span className="cell-subtext ftr-card-only">
                  {[item.worksheet, item.style].filter(Boolean).join(' · ') || '-'}
                </span>
              </td>
              <td className="pog-column-request nowrap">
                {item.worksheet ?? '-'}
                {item.style && <span className="cell-subtext">{item.style}</span>}
              </td>
              <td className="column-number nowrap" data-label="Qty">
                <span className="ftr-amount">
                  <b>{formatPoQuantity(item.qty)}</b> {item.unit}
                </span>
              </td>
              <td className="column-number nowrap" data-label="Price costing">
                <span className="ftr-amount">{item.priceCosting === null ? '-' : money(item.priceCosting)}</span>
              </td>
              <td className="column-number nowrap" data-label="Price">
                <span className="ftr-amount">{money(item.price)}</span>
              </td>
              <td className="column-number nowrap" data-label="Amount">
                <b className="amount ftr-amount">{money(item.qty * item.price)}</b>
              </td>
            </tr>
          ))}
          {po.items.length === 0 && (
            <tr>
              <td colSpan={6} className="muted">
                This PO has no items.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/** Other Cost PO, kolomnya sama dengan NDS: Category Type, Value, PPN, Description. Pengurang tampil minus. */
function PoNonGeneralCostsTable({ po }: { po: PoNonGeneral }) {
  return (
    <>
      <h3 className="ftr-lines-title pon-section-title">
        Other costs
        <span className="count-pill">{po.costs.length}</span>
      </h3>
      <div className="table-wrapper is-card">
        <table className="data-table is-compact ftr-line-table pon-cost-table">
          <thead>
            <tr>
              <th>Category</th>
              <th className="column-number">Value</th>
              <th>PPN</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {po.costs.map((cost, index) => (
              <tr key={index}>
                <td className="column-po">
                  <b>{cost.category || '-'}</b>
                </td>
                <td className="column-number nowrap" data-label="Value">
                  <span className={cost.amount < 0 ? 'ftr-amount pon-minus' : 'ftr-amount'}>
                    {po.currency} {formatAmount(cost.amount)}
                  </span>
                </td>
                <td data-label="PPN">
                  <span className="ftr-amount">{cost.isPpn ? `${formatPpnRate(OTHER_COST_PPN_PERCENT)}%` : '-'}</span>
                </td>
                <td className="pon-cost-description" data-label="Description">
                  <span className="ftr-amount">{cost.description || '-'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** Rincian total di bawah tabel: barang, Other Cost, Discount, PPN, lalu Total (sama dengan ringkasan PO NDS). */
function PoNonGeneralTotals({ po }: { po: PoNonGeneral }) {
  const money = (amount: number) => `${po.currency} ${formatAmount(amount)}`
  const ppnLabel = po.ppnRate > 0 ? `PPN ${formatPpnRate(po.ppnRate)}%` : 'PPN'

  return (
    <dl className="pog-totals">
      <div>
        <dt>Items</dt>
        <dd>{money(po.itemsTotal)}</dd>
      </div>
      {po.otherCostTotal !== 0 && (
        <div>
          <dt>Other costs</dt>
          <dd>{money(po.otherCostTotal)}</dd>
        </div>
      )}
      {po.discountTotal !== 0 && (
        <div>
          <dt>Discount</dt>
          <dd className="pon-minus">{money(-po.discountTotal)}</dd>
        </div>
      )}
      {po.ppnTotal !== 0 && (
        <div>
          <dt>{ppnLabel}</dt>
          <dd>{money(po.ppnTotal)}</dd>
        </div>
      )}
      <div className="is-total">
        <dt>Total</dt>
        <dd>{money(po.total)}</dd>
      </div>
    </dl>
  )
}

/** Timeline PO (process_logs NDS), urut dari yang terlama, sama dengan tombol timeline di baris NDS. */
function PoNonGeneralTimeline({ po }: { po: PoNonGeneral }) {
  return (
    <>
      <h3 className="ftr-lines-title pon-section-title">
        History
        <span className="count-pill">{po.history.length}</span>
      </h3>
      <div className="table-wrapper is-card mkt-timeline-card">
        {po.history.length === 0 ? (
          <p className="mkt-timeline-message">No history yet.</p>
        ) : (
          <ol className="mkt-timeline">
            {po.history.map((event, index) => {
              const note = getTimelineNote(event)
              return (
                <li key={index} className={getTimelineTone(event.action)}>
                  <time>{formatDateTime(event.at)}</time>
                  <div>
                    <p>{describeTimelineEvent(event)}</p>
                    {note && <p className="pon-timeline-note">{note}</p>}
                    <small>
                      {event.revision > 0 && <span className="mkt-timeline-type">Rev {event.revision}</span>}
                      {event.user || '-'}
                    </small>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </>
  )
}
