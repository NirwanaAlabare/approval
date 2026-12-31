import { useEffect, useRef } from 'react'

import { BackButton, StickyBackButton } from '@/components/BackLink'
import { CalendarIcon, CheckIcon, ClockIcon, FileTextIcon, UndoIcon, XIcon } from '@/components/icons'
import { formatAmount, formatDate, formatDateTime, formatWaitingTime } from '@/features/approval'
import { useStuckClass } from '@/lib/useStuckClass'

import { formatQuantity } from '../generalRequests'
import {
  describePo,
  describePoTotal,
  formatPercent,
  getPoStatusLabel,
  getPoStatusTone,
  getPoTotals,
  getSubmitterInitial,
  type PoGeneralApprovalDefinition,
  type PoGeneralStatusTone,
} from '../poGeneral'
import type { PoGeneral, PoGeneralAction, PoGeneralItem, PoGeneralStageApproval } from '../types'
import { CurrencyTotalLines } from './FtrParts'
import { PoGeneralBadge, PoRevisionTag } from './PoGeneralRows'

/** "drawer" = panel dari kanan di atas daftar (tablet, PC); "page" = halaman penuh pengganti daftar (HP). */
export type PoGeneralDetailPresentation = 'drawer' | 'page'

interface PoGeneralDetailProperties {
  approval: PoGeneralApprovalDefinition
  po: PoGeneral
  presentation: PoGeneralDetailPresentation
  /** true saat dialog konfirmasi sedang terbuka di atas detail ini (Escape jangan menutup detail). */
  isCoveredByDialog: boolean
  onRequestAction: (action: PoGeneralAction) => void
  onClose: () => void
}

/** Warna status di header navy: kuning (bawaan) = menunggu. */
const STATUS_PILL_CLASSES: Record<PoGeneralStatusTone, string> = {
  approved: 'mkt-status-pill is-approved',
  waiting: '',
  returned: 'mkt-status-pill is-cancel',
  cancelled: 'gr-status-pill is-muted',
}

/**
 * Detail satu PO General, isinya sama dengan baris yang dibuka di halaman approval NDS: jejak approval Manager dan
 * Director, tabel barang (Item, Type, Request No, Dept, Qty, Price, Subtotal), lalu rincian total. Tombol Return dan
 * Approve hanya ada di tab yang menunggu. Di tablet dan PC tampil sebagai panel dari kanan; di HP sebagai halaman
 * penuh. Tombol Escape menutup detail. Pasang dengan `key={id}`.
 */
export function PoGeneralDetail({
  approval,
  po,
  presentation,
  isCoveredByDialog,
  onRequestAction,
  onClose,
}: PoGeneralDetailProperties) {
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

  const canDecide = po.tab === 'waiting'
  const statusLabel = getPoStatusLabel(po)
  const statusPillClass = STATUS_PILL_CLASSES[getPoStatusTone(po)]
  const totals = getPoTotals(po)

  const detailBody = (
    <>
      <PoGeneralApprovalTrail po={po} />

      <div ref={toolbarElement} className="pvl-detail-toolbar ftr-detail-toolbar">
        {presentation === 'page' && <StickyBackButton onClick={onClose} />}
        <h3 className="ftr-lines-title">
          Items
          <span className="count-pill">{po.items.length}</span>
        </h3>
      </div>

      {po.notes && (
        <p className="gr-note">
          <b>PO note</b>
          {po.notes}
        </p>
      )}

      <PoGeneralItemsTable po={po} />
      <PoGeneralTotals po={po} />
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
          aria-labelledby="pog-drawer-title"
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="drawer-header">
            <div className="drawer-title-row">
              <div>
                <span className="hero-kicker">
                  <FileTextIcon size={14} />
                  PO General · {approval.stageName}
                </span>
                <h2 id="pog-drawer-title">
                  {po.number}
                  <PoRevisionTag po={po} />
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
                <dd>{po.supplier}</dd>
              </div>
              <div className="is-wide">
                <dt>Department</dt>
                <dd>{po.departments.join(', ') || '-'}</dd>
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
                  {canDecide && <small className="fact-subline">Waiting {formatWaitingTime(po.updatedAt)}</small>}
                </dd>
              </div>
              <div>
                <dt>Expected</dt>
                <dd>{formatDate(po.expectedDate)}</dd>
              </div>
              <div className="fact-total">
                <dt>Total</dt>
                <dd className="fact-amounts">
                  <CurrencyTotalLines totals={totals} />
                  <small className="fact-subline">{describePoTotal(po)}</small>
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
            {canDecide ? (
              <>
                <button type="button" className="button button-danger-soft" onClick={() => onRequestAction('return')}>
                  <UndoIcon size={16} />
                  Return PO
                </button>
                <button type="button" className="button button-approve" onClick={() => onRequestAction('approve')}>
                  <CheckIcon size={16} />
                  Approve PO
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
    <section className="pvl-detail-page" aria-labelledby="pog-detail-title">
      <BackButton onClick={onClose} />

      <header className="pvl-detail-card">
        <div className="pvl-detail-head">
          <span className="pvl-detail-avatar" aria-hidden="true">
            {getSubmitterInitial(po)}
          </span>
          <div className="pvl-detail-heading">
            <h1 id="pog-detail-title">{po.number}</h1>
            <div className="pvl-detail-tags">
              <span className={`pvl-detail-status ${statusPillClass}`}>{statusLabel}</span>
              {canDecide && <PoGeneralBadge po={po} />}
              <PoRevisionTag po={po} />
            </div>
          </div>
        </div>

        <p className="pvl-detail-description">{describePo(po)}</p>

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
            Expected {formatDate(po.expectedDate)}
          </span>
          {po.ppnRate > 0 && <span>Incl. PPN {formatPercent(po.ppnRate)}%</span>}
        </div>
      </header>

      <div className="pvl-detail-body">{detailBody}</div>

      {canDecide && (
        <footer className="pvl-detail-actions">
          <button type="button" className="approval-action-button is-cancel" onClick={() => onRequestAction('return')}>
            Return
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
 * Jejak approval di atas tabel barang, sama dengan NDS: Manager dan Director dengan nama dan waktunya (WIB), atau
 * belum. PO yang sudah tersimpan di Signalbit diberi keterangan.
 */
function PoGeneralApprovalTrail({ po }: { po: PoGeneral }) {
  const isWaitingFor = (status: string) => po.status === status
  const steps: { label: string; approvedBy: PoGeneralStageApproval | null; waits: boolean }[] = [
    { label: 'Manager', approvedBy: po.manager, waits: isWaitingFor('Awaiting Manager') },
    { label: 'Director', approvedBy: po.director, waits: isWaitingFor('Awaiting Director') },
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
 * Barang di dalam PO, kolomnya sama dengan tabel di halaman approval NDS: Item (kode dan Type di bawahnya), Request No,
 * Dept, Qty, Price dan Subtotal. Di tablet Request No dan Dept pindah ke bawah nama barang; di HP tiap barang jadi
 * kartu.
 */
function PoGeneralItemsTable({ po }: { po: PoGeneral }) {
  const money = (amount: number) => `${po.currency} ${formatAmount(amount)}`

  return (
    <div className="table-wrapper is-card">
      <table className="data-table is-compact ftr-line-table gr-item-table pog-item-table">
        <thead>
          <tr>
            <th>Item</th>
            <th className="pog-column-request">Request no</th>
            <th className="pog-column-dept">Dept</th>
            <th className="column-number">Qty</th>
            <th className="column-number">Price</th>
            <th className="column-number">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {po.items.map((item: PoGeneralItem) => (
            <tr key={item.id}>
              <td className="column-po">
                <b>{item.name}</b>
                {(item.code || item.type) && (
                  <span className="cell-subtext gr-item-code">
                    {[item.code, item.type].filter(Boolean).join(' · ')}
                  </span>
                )}
                <span className="cell-subtext ftr-card-only">
                  {[item.requestNumber, item.department].filter(Boolean).join(' · ') || '-'}
                </span>
              </td>
              <td className="pog-column-request nowrap">{item.requestNumber ?? '-'}</td>
              <td className="pog-column-dept">{item.department ?? '-'}</td>
              <td className="column-number nowrap" data-label="Qty">
                <span className="ftr-amount">
                  <b>{formatQuantity(item.qty)}</b> {item.unit}
                </span>
              </td>
              <td className="column-number nowrap" data-label="Price">
                <span className="ftr-amount">{money(item.price)}</span>
              </td>
              <td className="column-number nowrap" data-label="Subtotal">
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

/** Rincian total di bawah tabel barang: barang, Other Cost, PPN, lalu Total (sama dengan Total NDS). */
function PoGeneralTotals({ po }: { po: PoGeneral }) {
  const money = (amount: number) => `${po.currency} ${formatAmount(amount)}`
  const ppnLabel = po.ppnRate > 0 ? `PPN ${formatPercent(po.ppnRate)}%` : 'PPN'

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
