import { useEffect, useRef, type ReactNode } from 'react'

import { BackButton, StickyBackButton } from '@/components/BackLink'
import { CalendarIcon, CheckIcon, FileTextIcon, XIcon } from '@/components/icons'
import {
  formatDate,
  formatDateTime,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  pluralize,
} from '@/features/approval'
import { useStuckClass } from '@/lib/useStuckClass'

import type { FinanceApprovalDefinition } from '../financeApprovals'
import { formatFinanceValue } from '../financeFormat'
import { useFinanceDocumentDetail } from '../hooks/useFinanceDocumentDetail'
import type { CurrencyTotal, FinanceAction, FinanceDocument, FinanceFact } from '../types'
import { CurrencyTotalLines, DueDate } from './FinanceParts'
import { FinanceLinesTable, FinanceSummaryTable } from './FinanceLinesTable'

/** "drawer" = panel dari kanan di atas daftar (tablet, PC); "page" = halaman penuh pengganti daftar (HP). */
export type FinanceDetailPresentation = 'drawer' | 'page'

interface FinanceDocumentDetailProperties {
  approval: FinanceApprovalDefinition
  /** Dokumen dari antrean: nomor, pihak, pembuat dan total langsung tampil selama detailnya dimuat. */
  document: FinanceDocument
  presentation: FinanceDetailPresentation
  /** true saat dialog konfirmasi sedang terbuka di atas detail ini (Escape jangan menutup detail). */
  isCoveredByDialog: boolean
  onRequestAction: (action: FinanceAction) => void
  onClose: () => void
}

/** "draft" → "Draft", "FIRST APPROVED" → "First Approved", seperti status di halaman PHP. */
function formatStatus(status: string) {
  if (!status) return 'Draft'
  return status
    .toLowerCase()
    .split(' ')
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ')
}

/** Satu bagian berjudul di badan detail (data dokumen, satu tabel, ringkasan). */
function DetailSection({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="mkt-detail-block">
      <header className="mkt-detail-block-head">
        <h3>{title}</h3>
        {count !== undefined && <span className="count-pill">{count}</span>}
      </header>
      {children}
    </section>
  )
}

/**
 * Detail satu dokumen Finance, sama dengan detail PVL: data dokumen (seperti modal Detail di halaman PHP), tabel
 * barisnya, ringkasan angkanya, dan tombol Cancel/Approve untuk dokumen ini saja. Di tablet dan PC tampil sebagai
 * panel dari kanan; di HP sebagai halaman penuh. Tombol Escape menutup detail. Pasang dengan `key={number}`.
 */
export function FinanceDocumentDetail({
  approval,
  document,
  presentation,
  isCoveredByDialog,
  onRequestAction,
  onClose,
}: FinanceDocumentDetailProperties) {
  const { detail, isLoading, errorMessage } = useFinanceDocumentDetail(approval, document.number)
  const drawerElement = useRef<HTMLElement>(null)
  // Di HP judul bagian menempel di bawah navbar; saat menempel tombol Back kecil muncul di kirinya.
  const toolbarElement = useRef<HTMLDivElement>(null)
  useStuckClass(toolbarElement)

  useEffect(() => {
    if (isCoveredByDialog) return

    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    window.document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => window.document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isCoveredByDialog, onClose])

  // Selama panel terbuka, daftar di belakangnya tidak ikut tergulung, dan fokus keyboard pindah ke panel.
  useEffect(() => {
    if (presentation !== 'drawer') return

    const previousBodyOverflow = window.document.body.style.overflow
    window.document.body.style.overflow = 'hidden'
    drawerElement.current?.focus({ preventScroll: true })
    return () => {
      window.document.body.style.overflow = previousBodyOverflow
    }
  }, [presentation])

  // Selama detail dimuat, total dari antrean yang tampil; setelah itu total utama dari ringkasan detail.
  const mainSummary = detail?.summary.find((line) => line.isMain)
  const totals: CurrencyTotal[] = mainSummary
    ? [{ currency: mainSummary.currency, total: mainSummary.amount }]
    : document.totals
  const status = formatStatus(detail?.status ?? '')
  const waitingSeverity = getWaitingSeverity(document.waitingSince)
  const isLate = waitingSeverity === 'overdue'
  const kicker = [approval.title, document.type].filter(Boolean).join(' · ')
  // Sebelum detail dimuat, data kepala diambil dari baris antrean.
  const facts: FinanceFact[] = detail?.facts ?? [
    { label: approval.dateLabel, value: document.date ?? '', kind: 'date' },
    ...(approval.partyLabel ? [{ label: approval.partyLabel, value: document.party, kind: 'text' as const }] : []),
  ]

  const detailBody = (
    <>
      <div ref={toolbarElement} className="pvl-detail-toolbar ftr-detail-toolbar">
        {presentation === 'page' && <StickyBackButton onClick={onClose} />}
        <h3 className="ftr-lines-title">{approval.documentName} details</h3>
      </div>

      {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

      {isLoading ? (
        <p className="muted loading-text">Loading details...</p>
      ) : (
        detail && (
          <div className="mkt-detail-blocks fin-detail-blocks">
            {presentation === 'page' && (
              <DetailSection title="Document">
                <div className="table-wrapper is-card">
                  <dl className="mkt-values">
                    {detail.facts.map((fact) => (
                      <div key={fact.label}>
                        <dt>{fact.label}</dt>
                        <dd>{formatFinanceValue(fact.value, fact.kind)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </DetailSection>
            )}
            {detail.tables.map((table) => (
              <DetailSection key={table.title} title={table.title} count={table.lines.length}>
                <FinanceLinesTable table={table} />
              </DetailSection>
            ))}
            {detail.summary.length > 0 && (
              <DetailSection title="Summary">
                <FinanceSummaryTable summary={detail.summary} />
              </DetailSection>
            )}
          </div>
        )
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
          aria-labelledby="fin-drawer-title"
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="drawer-header">
            <div className="drawer-title-row">
              <div>
                <span className="hero-kicker">
                  <FileTextIcon size={14} />
                  {kicker}
                </span>
                <h2 id="fin-drawer-title">{document.displayNumber}</h2>
              </div>
              <span className="status-pill">{status}</span>
              <span className="spacer" />
              <button type="button" className="icon-button is-glass" onClick={onClose} aria-label="Close details">
                <XIcon />
              </button>
            </div>

            <dl className="drawer-facts fin-drawer-facts">
              {facts.map((fact) => (
                <div key={fact.label} className={fact.value.length > 40 ? 'is-wide' : undefined}>
                  <dt>{fact.label}</dt>
                  <dd>{formatFinanceValue(fact.value, fact.kind)}</dd>
                </div>
              ))}
              <div>
                <dt>Waiting since</dt>
                <dd>
                  {formatDateTime(document.waitingSince)}
                  <small className="fact-subline">
                    <span className={isLate ? 'is-late' : undefined}>{formatWaitingTime(document.waitingSince)}</span>
                  </small>
                </dd>
              </div>
              <div className="fact-total">
                <dt>{mainSummary?.label ?? 'Total'}</dt>
                <dd className="fact-amounts">
                  <CurrencyTotalLines totals={totals} />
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
            {approval.canCancel && (
              <button type="button" className="button button-danger-soft" onClick={() => onRequestAction('cancel')}>
                <XIcon size={16} />
                Cancel {approval.documentName}
              </button>
            )}
            <button type="button" className="button button-approve" onClick={() => onRequestAction('approve')}>
              <CheckIcon size={16} />
              Approve {approval.documentName}
            </button>
          </footer>
        </aside>
      </div>
    )
  }

  return (
    <section className="pvl-detail-page" aria-labelledby="fin-detail-title">
      <BackButton onClick={onClose} />

      <header className="pvl-detail-card">
        <div className="pvl-detail-head">
          <span className="pvl-detail-avatar" aria-hidden="true">
            {(document.createdBy[0] ?? '?').toUpperCase()}
          </span>
          <div className="pvl-detail-heading">
            <h1 id="fin-detail-title">{document.displayNumber}</h1>
            <div className="pvl-detail-tags">
              <span className="pvl-detail-status">{status}</span>
              <span className={`pvl-card-age is-${waitingSeverity}`}>
                {isLate
                  ? `Late · ${pluralize(getWaitingDays(document.waitingSince) ?? 0, 'day')}`
                  : formatWaitingTime(document.waitingSince)}
              </span>
            </div>
          </div>
        </div>

        {(document.party || document.description) && (
          <p className="pvl-detail-description">
            {[document.party, document.description].filter(Boolean).join(' · ')}
          </p>
        )}

        <div className="pvl-detail-total">
          <div>
            <small>{mainSummary?.label ?? 'Total'}</small>
            <CurrencyTotalLines totals={totals} />
          </div>
          <div className="is-right">
            <small>{approval.hasDueDate ? 'Due date' : approval.typeLabel}</small>
            <b>{approval.hasDueDate ? <DueDate dueDate={document.dueDate} /> : document.type || '-'}</b>
          </div>
        </div>

        <div className="pvl-detail-sub">
          <span>
            <CalendarIcon size={12} />
            {formatDate(document.date)}
          </span>
          <span>Created by {document.createdBy || '-'}</span>
        </div>
      </header>

      <div className="pvl-detail-body">{detailBody}</div>

      <footer className="pvl-detail-actions">
        {approval.canCancel && (
          <button type="button" className="approval-action-button is-cancel" onClick={() => onRequestAction('cancel')}>
            Cancel
          </button>
        )}
        <button type="button" className="approval-action-button is-approve" onClick={() => onRequestAction('approve')}>
          Approve
        </button>
      </footer>
    </section>
  )
}
