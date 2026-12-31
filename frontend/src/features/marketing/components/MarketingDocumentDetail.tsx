import { useEffect, useRef, useState, type ReactNode } from 'react'

import { BackButton, StickyBackButton } from '@/components/BackLink'
import { CalendarIcon, CheckIcon, FileTextIcon, SearchIcon, UndoIcon, UnlockIcon, XIcon } from '@/components/icons'
import {
  formatDate,
  formatDateTime,
  formatWaitingTime,
  getWaitingDays,
  getWaitingSeverity,
  pluralize,
  SegmentedTabPanel,
  SegmentedTabs,
  type SegmentedTab,
} from '@/features/approval'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

import { useMarketingDetail } from '../hooks/useMarketingDetail'
import { MARKETING_STATUS_LABELS, type MarketingApprovalDefinition } from '../marketingApprovals'
import { formatFixed, formatMarketingNumber, formatPrice } from '../marketingFormatters'
import type {
  BomDetail,
  CostingDetail,
  MarketingAction,
  MarketingDocument,
  MarketingLockState,
  MarketingStatus,
} from '../types'
import { countBomRows, countCostingRows } from '../detailSearch'
import { BomMaterials, BomOrderBreakdown } from './BomDetailSections'
import { CostingCostSheet, CostingSummary } from './CostingDetailSections'
import { MarketingImages } from './MarketingImages'
import { MarketingTimeline } from './MarketingTimeline'

type DetailTab = 'cost-sheet' | 'summary' | 'materials' | 'order' | 'images' | 'timeline'

/** "drawer" = panel dari kanan di atas daftar (tablet, PC); "page" = halaman penuh pengganti daftar (HP). */
export type MarketingDetailPresentation = 'drawer' | 'page'

const DETAIL_TABS_ID_PREFIX = 'mkt-detail'

interface MarketingDocumentDetailProperties {
  approval: MarketingApprovalDefinition
  documentId: number
  /** Baris dokumen ini di daftar (kalau ada di halaman yang dimuat): header langsung terisi sebelum detail datang. */
  listDocument: MarketingDocument | null
  presentation: MarketingDetailPresentation
  /** true saat dialog konfirmasi sedang terbuka di atas detail ini (Escape jangan menutup detail). */
  isCoveredByDialog: boolean
  onRequestAction: (action: MarketingAction, document: { id: number; number: string }) => void
  onClose: () => void
}

/** Isian header detail, dari detail (kalau sudah dimuat) atau dari baris daftar. */
interface HeaderInfo {
  number: string
  status: MarketingStatus | null
  buyer: string | null
  buyerCode: string | null
  style: string | null
  brand: string | null
  season: string | null
  qty: number | null
  unit: string | null
  confirmPrice: number | null
  currency: string | null
  salesOrder: string | null
  worksheet: string | null
  costingNumber: string | null
  date: string | null
}

function headerFromCosting(detail: CostingDetail): HeaderInfo {
  const { costing, summary } = detail
  return {
    number: costing.number,
    status: costing.status,
    buyer: costing.buyerName,
    buyerCode: costing.buyerCode,
    style: costing.style,
    brand: costing.brand,
    season: costing.season,
    qty: costing.qtyPlanned,
    unit: costing.unit || 'PCS',
    confirmPrice: summary.confirmPrice,
    currency: summary.confirmCurrency,
    salesOrder: costing.salesOrder?.soNo ?? null,
    worksheet: null,
    costingNumber: costing.number,
    date: costing.costingDate,
  }
}

function headerFromBom(detail: BomDetail, listDocument: MarketingDocument | null): HeaderInfo {
  const { header } = detail
  return {
    number: header.bomNo,
    status: detail.status,
    buyer: header.buyer,
    buyerCode: header.buyerCode,
    style: header.style,
    brand: header.brand,
    season: header.season,
    qty: header.plannedQty,
    unit: header.unit || 'PCS',
    confirmPrice: listDocument?.confirmPrice ?? null,
    currency: listDocument?.currency ?? null,
    salesOrder: header.soNo,
    worksheet: header.noWs,
    costingNumber: header.costingNo,
    date: listDocument?.date ?? null,
  }
}

function headerFromList(document: MarketingDocument | null): HeaderInfo | null {
  if (!document) return null
  return {
    number: document.number,
    status: document.status,
    buyer: document.buyer,
    buyerCode: null,
    style: document.style,
    brand: document.brand,
    season: null,
    qty: document.qty,
    unit: null,
    confirmPrice: document.confirmPrice,
    currency: document.currency,
    salesOrder: document.salesOrderNumbers,
    worksheet: document.worksheet,
    costingNumber: document.costingNumber,
    date: document.date,
  }
}

/** Keterangan kunci dokumen (sama dengan kotak kunci di halaman detail NDS). */
function describeLock(approval: MarketingApprovalDefinition, lock: MarketingLockState | undefined): string | null {
  switch (lock?.state) {
    case 'locked':
      return `This ${approval.documentName} is approved and locked.`
    case 'requested':
      return approval.isUnlock
        ? `Unlock requested${lock.requestedAt ? ` on ${formatDateTime(lock.requestedAt)}` : ''}. Unlock it so the staff can change this ${approval.documentName}.`
        : `Unlock requested${lock.requestedAt ? ` on ${formatDateTime(lock.requestedAt)}` : ''}. Waiting for the marketing manager's decision in NDS.`
    case 'unlocked':
      return `Unlocked${lock.unlockedAt ? ` since ${formatDateTime(lock.unlockedAt)}` : ''}. After the staff saves it, it needs to be approved again.`
    case 'submitted':
      return `A revision of this ${approval.documentName} is waiting for approval.`
    default:
      return null
  }
}

/**
 * Detail satu Costing / BOM dengan tampilan detail antrean Finance: di tablet dan PC panel dari kanan, di HP halaman
 * penuh. Isinya data halaman detail NDS (dihitung backend dengan rumus NDS) dalam beberapa tab, dengan pencarian
 * baris, dan Cancel / Return / Approve kalau dokumennya Awaiting Approval; di menu unlock alasan request dan Unlock
 * selama request-nya masih menunggu. Escape menutup detail.
 * Pasang dengan key={documentId} supaya data dan tab kembali ke awal setiap dokumen lain dibuka.
 */
export function MarketingDocumentDetail({
  approval,
  documentId,
  listDocument,
  presentation,
  isCoveredByDialog,
  onRequestAction,
  onClose,
}: MarketingDocumentDetailProperties) {
  const { costing, bom, isLoading, errorMessage } = useMarketingDetail(approval, documentId)
  const [activeTab, setActiveTab] = useState<DetailTab>(approval.isBom ? 'materials' : 'cost-sheet')
  const [searchText, setSearchText] = useState('')
  const drawerElement = useRef<HTMLElement>(null)
  // Di HP tab dan kotak cari menempel di bawah navbar; saat menempel tombol Back kecil muncul di kiri tab. Pindah tab
  // atau mengetik di kotak cari saat menempel tidak memunculkan lagi kartu navy di atas: bar tetap menempel.
  const toolbarElement = useRef<HTMLDivElement>(null)
  useStuckClass(toolbarElement)
  useKeepStuckWhenChanged(toolbarElement, activeTab)
  useKeepStuckWhenChanged(toolbarElement, searchText)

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

  const header = costing
    ? headerFromCosting(costing)
    : bom
      ? headerFromBom(bom, listDocument)
      : headerFromList(listDocument)
  const status = header?.status ?? null
  const lock = costing?.costing.lock ?? bom?.lock
  // Menu unlock: bisa di-unlock selama request-nya menunggu (dari detail; sebelum detail datang, dari baris daftar).
  const canDecide = approval.isUnlock
    ? lock
      ? lock.state === 'requested'
      : listDocument?.unlockPending === true
    : status === 'awaiting'
  const number = header?.number ?? '…'
  // Menunggu approval sejak terakhir disimpan; di menu unlock sejak request unlock.
  const waitingSince = approval.isUnlock
    ? (listDocument?.unlockRequestedAt ?? lock?.requestedAt ?? null)
    : (listDocument?.waitingSince ?? null)
  const waitingLabel = approval.isUnlock ? 'Unlock asked' : 'Waiting since'
  const waitingSeverity = getWaitingSeverity(waitingSince)
  const isLate = canDecide && waitingSeverity === 'overdue'
  const lockMessage = describeLock(approval, lock)
  const imageCount = costing?.imageCount ?? bom?.imageCount ?? 0
  const note = listDocument?.status === 'return' || listDocument?.status === 'cancel' ? listDocument.note : null

  const searchWords = searchText.trim().toLowerCase()
  const isSearching = searchWords !== ''
  const searchesRows = activeTab === 'cost-sheet' || activeTab === 'materials'

  /** Jumlah baris tabel di tab; saat mencari ditulis "3/45". */
  function rowCountLabel(countFor: (words: string) => number): ReactNode {
    if (isLoading || errorMessage) return undefined
    const totalCount = countFor('')
    return isSearching ? `${countFor(searchWords)}/${totalCount}` : totalCount
  }

  const tabs: SegmentedTab<DetailTab>[] = approval.isBom
    ? [
        {
          id: 'materials',
          label: 'Materials',
          count: bom ? rowCountLabel((words) => countBomRows(bom, words)) : undefined,
        },
        { id: 'order', label: 'Order breakdown', shortLabel: 'Order' },
      ]
    : [
        {
          id: 'cost-sheet',
          label: 'Cost sheet',
          shortLabel: 'Costs',
          count: costing ? rowCountLabel((words) => countCostingRows(costing, words)) : undefined,
        },
        { id: 'summary', label: 'Summary' },
      ]
  if (imageCount > 0) tabs.push({ id: 'images', label: 'Images', count: imageCount })
  tabs.push({ id: 'timeline', label: 'Timeline' })

  function renderActiveTab() {
    if (activeTab === 'timeline') {
      return (
        <div className="table-wrapper is-card mkt-timeline-card">
          <MarketingTimeline approval={approval} documentId={documentId} />
        </div>
      )
    }
    if (activeTab === 'images') {
      return <MarketingImages approval={approval} documentId={documentId} imageCount={imageCount} />
    }
    if (costing) {
      return activeTab === 'summary' ? (
        <CostingSummary costing={costing} />
      ) : (
        <CostingCostSheet costing={costing} searchWords={searchWords} />
      )
    }
    if (bom) {
      return activeTab === 'order' ? (
        <BomOrderBreakdown bom={bom} />
      ) : (
        <BomMaterials bom={bom} searchWords={searchWords} />
      )
    }
    return null
  }

  const alerts = (
    <>
      {note && (
        <p className="alert alert-warning mkt-detail-alert">
          <b>{status === 'cancel' ? 'Cancel note' : 'Return note'}:</b> {note}
        </p>
      )}
      {lockMessage && <p className="alert mkt-detail-alert mkt-lock-alert">{lockMessage}</p>}
      {approval.isUnlock && canDecide && listDocument?.unlockReason && (
        <p className="alert alert-warning mkt-detail-alert">
          <b>Unlock reason:</b> {listDocument.unlockReason}
          {listDocument.unlockRequestedBy && ` (asked by ${listDocument.unlockRequestedBy})`}
        </p>
      )}
      {bom && bom.staleChanges.length > 0 && (
        <div className="alert alert-warning mkt-detail-alert">
          <b>The BOM needs an update:</b> the Sales Order or Costing changed after the BOM was saved.
          <ul>
            {bom.staleChanges.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  )

  const detailBody = (
    <>
      {alerts}
      <div ref={toolbarElement} className="pvl-detail-toolbar mkt-detail-toolbar">
        {presentation === 'page' && <StickyBackButton onClick={onClose} />}
        <SegmentedTabs
          tabs={tabs}
          activeTabId={activeTab}
          onChange={setActiveTab}
          ariaLabel={`${approval.documentName} details`}
          idPrefix={DETAIL_TABS_ID_PREFIX}
        />
        {searchesRows && !isLoading && !errorMessage && (
          <label className="search-box is-small">
            <SearchIcon />
            <input
              type="search"
              placeholder={approval.isBom ? 'Search content, item, supplier' : 'Search content, description, supplier'}
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                // Escape pertama mengosongkan pencarian; detail baru tertutup kalau pencarian sudah kosong.
                if (event.key === 'Escape' && searchText) {
                  event.stopPropagation()
                  setSearchText('')
                }
              }}
              aria-label={`Search ${approval.documentName} rows`}
            />
          </label>
        )}
      </div>

      {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

      {isLoading ? (
        <p className="muted loading-text">Loading {approval.documentName} details...</p>
      ) : (
        !errorMessage && (
          <SegmentedTabPanel idPrefix={DETAIL_TABS_ID_PREFIX} tabId={activeTab}>
            {renderActiveTab()}
          </SegmentedTabPanel>
        )
      )}
    </>
  )

  const requestAction = (action: MarketingAction) => onRequestAction(action, { id: documentId, number })
  const statusLabel = status ? MARKETING_STATUS_LABELS[status] : null
  const waitingLine = waitingSince && (
    <>
      {formatDateTime(waitingSince)} ·{' '}
      <span className={isLate ? 'is-late' : undefined}>{formatWaitingTime(waitingSince)}</span>
    </>
  )
  const price = header && (
    <span className="amount-line">
      {header.currency && <span className="currency-code">{header.currency}</span>}
      <b className="amount">{formatPrice(header.confirmPrice, header.currency)}</b>
    </span>
  )

  if (presentation === 'drawer') {
    return (
      <div className="drawer-backdrop" onMouseDown={onClose}>
        <aside
          ref={drawerElement}
          className="drawer mkt-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mkt-drawer-title"
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="drawer-header">
            <div className="drawer-title-row">
              <div>
                <span className="hero-kicker">
                  <FileTextIcon size={14} />
                  {approval.title}
                </span>
                <h2 id="mkt-drawer-title">{number}</h2>
              </div>
              {statusLabel && <span className={`status-pill mkt-status-pill is-${status}`}>{statusLabel}</span>}
              <span className="spacer" />
              <button type="button" className="icon-button is-glass" onClick={onClose} aria-label="Close details">
                <XIcon />
              </button>
            </div>

            <dl className="drawer-facts">
              <Fact label="Buyer" value={header?.buyer} subline={header?.buyerCode} />
              <Fact
                label="Style"
                value={header?.style}
                subline={[header?.brand, header?.season].filter(Boolean).join(' · ')}
              />
              {approval.isBom ? (
                <Fact
                  label="Worksheet"
                  value={header?.worksheet}
                  subline={header?.salesOrder && `SO ${header.salesOrder}`}
                />
              ) : (
                <Fact
                  label={canDecide ? waitingLabel : `${approval.documentName} date`}
                  value={canDecide && waitingSince ? formatDate(waitingSince) : formatDate(header?.date ?? null)}
                  subline={canDecide ? waitingLine : header?.salesOrder && `SO ${header.salesOrder}`}
                />
              )}
              {approval.isBom && (
                <Fact label="Costing" value={header?.costingNumber} subline={canDecide && waitingLine} />
              )}
              <Fact
                label="Qty planned"
                value={
                  header?.qty === null || header?.qty === undefined
                    ? null
                    : `${formatFixed(header.qty, 0)} ${header.unit ?? ''}`
                }
              />
              <div className={approval.isBom ? 'fact-total' : 'fact-total is-double'}>
                <dt>{approval.isBom ? 'Total value' : 'Confirm price'}</dt>
                <dd className="fact-amounts">
                  {approval.isBom ? (
                    <span className="amount-line">
                      <b className="amount">{bom ? formatFixed(bom.totalValue, 2) : '–'}</b>
                    </span>
                  ) : (
                    price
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
            {canDecide && approval.isUnlock ? (
              <button type="button" className="button button-unlock" onClick={() => requestAction('unlock')}>
                <UnlockIcon size={16} />
                Unlock {approval.documentName}
              </button>
            ) : canDecide ? (
              <>
                <button type="button" className="button button-danger-soft" onClick={() => requestAction('cancel')}>
                  <XIcon size={16} />
                  Cancel
                </button>
                <button type="button" className="button button-return" onClick={() => requestAction('return')}>
                  <UndoIcon size={16} />
                  Return to staff
                </button>
                <button type="button" className="button button-approve" onClick={() => requestAction('approve')}>
                  <CheckIcon size={16} />
                  Approve {approval.documentName}
                </button>
              </>
            ) : (
              <button type="button" className="button" onClick={onClose}>
                Close
              </button>
            )}
          </footer>
        </aside>
      </div>
    )
  }

  return (
    <section className="pvl-detail-page" aria-labelledby="mkt-detail-title">
      <BackButton onClick={onClose} />

      <header className="pvl-detail-card">
        <div className="pvl-detail-head">
          <span className="pvl-detail-avatar" aria-hidden="true">
            {(header?.buyer?.[0] ?? '?').toUpperCase()}
          </span>
          <div className="pvl-detail-heading">
            <h1 id="mkt-detail-title">{number}</h1>
            <div className="pvl-detail-tags">
              {statusLabel && <span className={`pvl-detail-status mkt-status-pill is-${status}`}>{statusLabel}</span>}
              {canDecide && waitingSince && (
                <span className={`pvl-card-age is-${waitingSeverity}`}>
                  {isLate
                    ? `Late · ${pluralize(getWaitingDays(waitingSince) ?? 0, 'day')}`
                    : formatWaitingTime(waitingSince)}
                </span>
              )}
            </div>
          </div>
        </div>

        {header && (header.brand || header.style) && (
          <p className="pvl-detail-description">
            {[header.buyer, header.brand, header.style].filter(Boolean).join(' · ')}
          </p>
        )}

        <div className="pvl-detail-total">
          <div>
            <small>{approval.isBom ? 'Total value' : 'Confirm price'}</small>
            {approval.isBom ? (
              <span className="amount-line">
                <b className="amount">{bom ? formatFixed(bom.totalValue, 2) : '–'}</b>
              </span>
            ) : (
              price
            )}
          </div>
          <div className="is-right">
            <small>Qty planned</small>
            <b>{header?.qty === null || header?.qty === undefined ? '-' : formatMarketingNumber(header.qty)}</b>
          </div>
        </div>

        <div className="pvl-detail-sub">
          <span>
            <CalendarIcon size={12} />
            {formatDate(header?.date ?? null)}
          </span>
          {approval.isBom ? (
            <span>
              {header?.worksheet ?? '-'} · {header?.costingNumber ?? '-'}
            </span>
          ) : (
            <span>{header?.salesOrder ? `SO ${header.salesOrder}` : 'No sales order yet'}</span>
          )}
        </div>
      </header>

      <div className="pvl-detail-body">{detailBody}</div>

      {canDecide && (
        <footer className="pvl-detail-actions mkt-detail-actions">
          {approval.isUnlock ? (
            <button type="button" className="approval-action-button is-unlock" onClick={() => requestAction('unlock')}>
              <UnlockIcon size={18} />
              Unlock {approval.documentName}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="approval-action-button is-cancel"
                onClick={() => requestAction('cancel')}
              >
                Cancel
              </button>
              <button
                type="button"
                className="approval-action-button is-return"
                onClick={() => requestAction('return')}
              >
                Return
              </button>
              <button
                type="button"
                className="approval-action-button is-approve"
                onClick={() => requestAction('approve')}
              >
                Approve
              </button>
            </>
          )}
        </footer>
      )}
    </section>
  )
}

/** Satu kotak fakta di header panel. */
function Fact({ label, value, subline }: { label: string; value: ReactNode; subline?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value || <span className="is-faded">-</span>}
        {subline && <small className="fact-subline">{subline}</small>}
      </dd>
    </div>
  )
}
