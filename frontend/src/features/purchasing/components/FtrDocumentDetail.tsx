import { useEffect, useRef } from 'react'

import { StickyBackButton } from '@/components/BackLink'
import { ArrowLeftIcon, CalendarIcon, CheckIcon, FileTextIcon, WalletIcon, XIcon } from '@/components/icons'
import {
  formatAmount,
  formatDate,
  formatDateTime,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  pluralize,
} from '@/features/approval'
import { useStuckClass } from '@/lib/useStuckClass'

import { sumLinesPerCurrency } from '../ftrSummaries'
import { useFtrDetail } from '../hooks/useFtrDetail'
import type { PurchasingApprovalDefinition } from '../purchasingApprovals'
import type { CurrencyTotal, FtrDocument, PurchasingAction } from '../types'
import { CurrencyTotalLines, DownPaymentLines } from './FtrParts'
import { FtrLinesTable } from './FtrLinesTable'

/** "drawer" = panel dari kanan di atas daftar (tablet, PC); "page" = halaman penuh pengganti daftar (HP). */
export type FtrDetailPresentation = 'drawer' | 'page'

interface FtrDocumentDetailProperties {
  approval: PurchasingApprovalDefinition
  /** FTR dari antrean: nomor, supplier, pembuat dan total langsung tampil selama PO-nya dimuat. */
  ftr: FtrDocument
  presentation: FtrDetailPresentation
  /** true saat dialog konfirmasi sedang terbuka di atas detail ini (Escape jangan menutup detail). */
  isCoveredByDialog: boolean
  onRequestAction: (action: PurchasingAction) => void
  onClose: () => void
}

/** "draft" → "Draft", seperti status di halaman PHP. */
function formatStatus(status: string) {
  return status ? status[0].toUpperCase() + status.slice(1) : 'Draft'
}

/**
 * Detail satu FTR, sama dengan detail PVL di Finance: data FTR dan totalnya (seperti modal Detail di halaman PHP),
 * tabel PO-nya, dan tombol Cancel/Approve untuk FTR ini saja. Di tablet dan PC tampil sebagai panel dari kanan; di HP
 * sebagai halaman penuh. Tombol Escape menutup detail. Pasang dengan `key={number}`.
 */
export function FtrDocumentDetail({
  approval,
  ftr,
  presentation,
  isCoveredByDialog,
  onRequestAction,
  onClose,
}: FtrDocumentDetailProperties) {
  const { detail, isLoading, errorMessage } = useFtrDetail(approval, ftr.number)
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

  // Selama PO dimuat, angka dari antrean yang tampil; setelah itu dihitung dari semua baris PO (seperti modal PHP).
  const lines = detail?.lines ?? []
  const hasLines = detail !== null
  const totals = hasLines ? sumLinesPerCurrency(lines, (line) => line.total) : ftr.totals
  const downPaymentTotals = approval.isDownPayment
    ? hasLines
      ? sumLinesPerCurrency(lines, (line) => line.downPayment)
      : (ftr.downPaymentTotals ?? [])
    : null
  const amountFacts: { label: string; totals: CurrencyTotal[] | null; isMain?: boolean }[] = approval.isDownPayment
    ? [
        { label: 'Total PO', totals },
        { label: 'DP amount', totals: downPaymentTotals, isMain: true },
        { label: 'Balance', totals: hasLines ? sumLinesPerCurrency(lines, (line) => line.balance) : null },
      ]
    : [
        { label: 'Subtotal', totals: hasLines ? sumLinesPerCurrency(lines, (line) => line.subtotal) : null },
        { label: 'Tax', totals: hasLines ? sumLinesPerCurrency(lines, (line) => line.tax) : null },
        { label: 'Total', totals, isMain: true },
      ]

  const status = formatStatus(detail?.status ?? '')
  const paymentDate = detail ? formatDate(detail.paymentDate) : '…'
  const waitingSeverity = getWaitingSeverity(ftr.createdAt)
  const isLate = waitingSeverity === 'overdue'
  const poCount = hasLines ? lines.length : ftr.poNumbers.length

  const detailBody = (
    <>
      <div ref={toolbarElement} className="pvl-detail-toolbar ftr-detail-toolbar">
        {presentation === 'page' && <StickyBackButton onClick={onClose} />}
        <h3 className="ftr-lines-title">
          Purchase orders
          {hasLines && <span className="count-pill">{lines.length}</span>}
        </h3>
      </div>

      {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

      {isLoading ? (
        <p className="muted loading-text">Loading purchase orders...</p>
      ) : (
        !errorMessage && <FtrLinesTable lines={lines} isDownPayment={approval.isDownPayment} />
      )}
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
          aria-labelledby="ftr-drawer-title"
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="drawer-header">
            <div className="drawer-title-row">
              <div>
                <span className="hero-kicker">
                  <FileTextIcon size={14} />
                  {approval.documentName}
                </span>
                <h2 id="ftr-drawer-title">{ftr.number}</h2>
              </div>
              <span className="status-pill">{status}</span>
              <span className="spacer" />
              <button type="button" className="icon-button is-glass" onClick={onClose} aria-label="Close details">
                <XIcon />
              </button>
            </div>

            <dl className="drawer-facts">
              <div>
                <dt>FTR date</dt>
                <dd>{formatDate(ftr.date)}</dd>
              </div>
              <div>
                <dt>Payment date</dt>
                <dd>{paymentDate}</dd>
              </div>
              <div>
                <dt>Created by</dt>
                <dd>
                  {ftr.createdBy || '-'}
                  <small className="fact-subline">
                    {formatDateTime(ftr.createdAt)} ·{' '}
                    <span className={isLate ? 'is-late' : undefined}>{formatWaitingTime(ftr.createdAt)}</span>
                  </small>
                </dd>
              </div>
              <div className="is-wide">
                <dt>Supplier</dt>
                <dd>{ftr.supplier || <span className="is-faded">No supplier</span>}</dd>
              </div>
              {amountFacts.map((fact) => (
                <div key={fact.label} className={fact.isMain ? 'fact-total' : undefined}>
                  <dt>{fact.label}</dt>
                  <dd className="fact-amounts">
                    {fact.totals ? <CurrencyTotalLines totals={fact.totals} /> : <span className="is-faded">…</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </header>

          <div className="drawer-body">{detailBody}</div>

          <footer className="drawer-footer">
            <span className="drawer-footer-hint">
              Press <kbd>Esc</kbd> to close
            </span>
            <span className="spacer" />
            <button type="button" className="button button-danger-soft" onClick={() => onRequestAction('cancel')}>
              <XIcon size={16} />
              Cancel {approval.documentName}
            </button>
            <button type="button" className="button button-approve" onClick={() => onRequestAction('approve')}>
              <CheckIcon size={16} />
              Approve {approval.documentName}
            </button>
          </footer>
        </aside>
      </div>
    )
  }

  // FTR DP: sisa yang belum dibayar, di samping tanggal bayar.
  const balanceTotals = amountFacts.find((fact) => fact.label === 'Balance')?.totals ?? []

  return (
    <section className="pvl-detail-page" aria-labelledby="ftr-detail-title">
      <button type="button" className="back-link" onClick={onClose}>
        <span>
          <ArrowLeftIcon size={16} />
        </span>
        Back
      </button>

      <header className="pvl-detail-card">
        <div className="pvl-detail-head">
          <span className="pvl-detail-avatar" aria-hidden="true">
            {(ftr.createdBy[0] ?? '?').toUpperCase()}
          </span>
          <div className="pvl-detail-heading">
            <h1 id="ftr-detail-title">{ftr.number}</h1>
            <div className="pvl-detail-tags">
              <span className="pvl-detail-status">{status}</span>
              <span className={`pvl-card-age is-${waitingSeverity}`}>
                {isLate
                  ? `Late · ${pluralize(getWaitingDays(ftr.createdAt) ?? 0, 'day')}`
                  : formatWaitingTime(ftr.createdAt)}
              </span>
            </div>
          </div>
        </div>

        {ftr.supplier && <p className="pvl-detail-description">{ftr.supplier}</p>}

        <div className="pvl-detail-total">
          <div>
            <small>{approval.totalLabel}</small>
            <CurrencyTotalLines totals={totals} />
            {downPaymentTotals && <DownPaymentLines totals={downPaymentTotals} />}
          </div>
          <div className="is-right">
            <small>POs</small>
            <b>{poCount}</b>
          </div>
        </div>

        <div className="pvl-detail-sub">
          <span className={isLate ? 'is-late' : undefined}>
            <CalendarIcon size={12} />
            {formatDate(ftr.date)}
          </span>
          <span>Created by {ftr.createdBy || '-'}</span>
        </div>

        <div className="pvl-detail-sub">
          <span>
            <WalletIcon size={12} />
            Pay on {paymentDate}
          </span>
          {balanceTotals.map((balance) => (
            <span key={balance.currency}>
              Balance {balance.currency} {formatAmount(balance.total)}
            </span>
          ))}
        </div>
      </header>

      <div className="pvl-detail-body">{detailBody}</div>

      <footer className="pvl-detail-actions">
        <button type="button" className="approval-action-button is-cancel" onClick={() => onRequestAction('cancel')}>
          Cancel
        </button>
        <button type="button" className="approval-action-button is-approve" onClick={() => onRequestAction('approve')}>
          Approve
        </button>
      </footer>
    </section>
  )
}
