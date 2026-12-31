import { useEffect, useMemo, useRef, useState } from 'react'

import { BackButton, StickyBackButton } from '@/components/BackLink'
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  FileTextIcon,
  SearchIcon,
  WalletIcon,
  XIcon,
} from '@/components/icons'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

import { useApprovalQueueDefinition } from '../approvalQueues'
import {
  formatDate,
  formatDateTime,
  formatPayingAccount,
  formatWaitingTime,
  getPaymentVoucherTypeLabel,
  getWaitingDays,
  getWaitingSeverity,
  pluralize,
} from '../formatters'
import { usePaymentVouchersInList } from '../hooks/usePaymentVouchersInList'
import { summarizePaymentVouchers, sumTotalsPerCurrency } from '../paymentVoucherSummaries'
import type { ApprovalAction, PaymentVoucherInList, PaymentVoucherList } from '../types'
import { PaymentVoucherGroupSummaryTable } from './PaymentVoucherGroupSummaryTable'
import { CurrencyTotalLines } from './PaymentVoucherListParts'
import { PaymentVoucherTable } from './PaymentVoucherTable'
import { SegmentedTabPanel, SegmentedTabs } from './SegmentedTabs'

type DetailTab = 'payment-vouchers' | 'supplier-summary'

/** "drawer" = panel dari kanan di atas daftar (tablet, PC); "page" = halaman penuh pengganti daftar (HP). */
export type PaymentVoucherListDetailPresentation = 'drawer' | 'page'

const DETAIL_TABS_ID_PREFIX = 'pvl-detail'
/** Di HP daftar voucher dibuka bertahap: sekian baris dulu, lalu "See more". */
const VOUCHERS_SHOWN_PER_STEP = 10

interface PaymentVoucherListDetailProperties {
  paymentVoucherList: PaymentVoucherList
  presentation: PaymentVoucherListDetailPresentation
  /** true saat dialog konfirmasi sedang terbuka di atas detail ini (Escape jangan menutup detail). */
  isCoveredByDialog: boolean
  onRequestAction: (action: ApprovalAction) => void
  onClose: () => void
}

function voucherMatchesSearch(voucher: PaymentVoucherInList, searchWords: string) {
  return [voucher.pvNumber, voucher.supplier, voucher.description, getPaymentVoucherTypeLabel(voucher.type)]
    .join(' ')
    .toLowerCase()
    .includes(searchWords)
}

/**
 * Detail satu dokumen (PVL atau Payment List): datanya dan totalnya, pencarian, dua tab (daftar Payment
 * Voucher dan ringkasan per supplier), dan tombol Cancel/Approve untuk dokumen ini saja. Payment List
 * juga menampilkan rekening pembayar, dan untuk second approval siapa yang melakukan first approval.
 * Di tablet dan PC tampil sebagai panel dari kanan di atas daftar; di HP sebagai halaman penuh
 * (seperti prototipe "Approval HP"). Tombol Escape menutup detail.
 * Pasang dengan `key={plNumber}` supaya data dan tab kembali ke awal setiap dokumen lain dibuka.
 */
export function PaymentVoucherListDetail({
  paymentVoucherList,
  presentation,
  isCoveredByDialog,
  onRequestAction,
  onClose,
}: PaymentVoucherListDetailProperties) {
  const queue = useApprovalQueueDefinition()
  const { paymentVouchers, isLoading, errorMessage } = usePaymentVouchersInList(queue, paymentVoucherList.plNumber)
  const [activeTab, setActiveTab] = useState<DetailTab>('payment-vouchers')
  const [searchText, setSearchText] = useState('')
  const [shownVoucherCount, setShownVoucherCount] = useState(VOUCHERS_SHOWN_PER_STEP)
  const drawerElement = useRef<HTMLElement>(null)
  // Di HP tab dan kotak cari menempel di bawah navbar; saat menempel tombol Back kecil muncul di kiri tab.
  const toolbarElement = useRef<HTMLDivElement>(null)
  useStuckClass(toolbarElement)
  // Pindah tab atau mengetik di kotak cari saat bar menempel: bar tetap menempel, kartu navy di atas tidak muncul lagi.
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

  // Total dari daftar antrean langsung tampil; setelah voucher dimuat, dihitung ulang dari voucher yang terbaru.
  const loadedTotalsPerCurrency = useMemo(() => sumTotalsPerCurrency(paymentVouchers), [paymentVouchers])
  const totalsPerCurrency = isLoading || errorMessage ? paymentVoucherList.totals : loadedTotalsPerCurrency
  // Ringkasan dihitung dari semua voucher, jadi total dan persennya tetap utuh walaupun sedang mencari.
  const supplierSummaries = useMemo(
    () => summarizePaymentVouchers(paymentVouchers, (voucher) => voucher.supplier),
    [paymentVouchers],
  )

  const searchWords = searchText.trim().toLowerCase()
  const isSearching = searchWords !== ''
  const visibleVouchers = isSearching
    ? paymentVouchers.filter((voucher) => voucherMatchesSearch(voucher, searchWords))
    : paymentVouchers
  const visibleSupplierSummaries = isSearching
    ? supplierSummaries.filter((summary) =>
        [summary.groupName, ...summary.paymentVoucherNumbers].join(' ').toLowerCase().includes(searchWords),
      )
    : supplierSummaries

  /** Jumlah baris di tiap tab; saat mencari ditulis "3/45". */
  function countLabel(visibleCount: number, totalCount: number) {
    if (isLoading || errorMessage) return undefined
    return isSearching ? `${visibleCount}/${totalCount}` : totalCount
  }

  const emptyMessage = isSearching
    ? `Nothing matches “${searchText.trim()}”.`
    : `This ${queue.shortName} has no active payment vouchers.`

  // Di HP voucher dibuka bertahap (kecuali saat mencari, semua hasil langsung tampil).
  // Di panel semua voucher langsung tampil; panelnya yang digulung.
  const limitsVoucherRows = presentation === 'page' && !isSearching
  const shownVouchers = limitsVoucherRows ? visibleVouchers.slice(0, shownVoucherCount) : visibleVouchers
  const hiddenVoucherCount = visibleVouchers.length - shownVouchers.length
  const nextStepCount = Math.min(VOUCHERS_SHOWN_PER_STEP, hiddenVoucherCount)

  const detailBody = (
    <>
      <div ref={toolbarElement} className="pvl-detail-toolbar">
        {presentation === 'page' && <StickyBackButton onClick={onClose} />}
        <SegmentedTabs
          tabs={[
            {
              id: 'payment-vouchers',
              label: 'Payment vouchers',
              shortLabel: 'Vouchers',
              count: countLabel(visibleVouchers.length, paymentVouchers.length),
            },
            {
              id: 'supplier-summary',
              label: 'Supplier summary',
              shortLabel: 'Suppliers',
              count: countLabel(visibleSupplierSummaries.length, supplierSummaries.length),
            },
          ]}
          activeTabId={activeTab}
          onChange={setActiveTab}
          ariaLabel={`${queue.shortName} details`}
          idPrefix={DETAIL_TABS_ID_PREFIX}
        />
        {!isLoading && !errorMessage && paymentVouchers.length > 0 && (
          <label className="search-box is-small">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search PV number or supplier"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                // Escape pertama mengosongkan pencarian; detail baru tertutup kalau pencarian sudah kosong.
                if (event.key === 'Escape' && searchText) {
                  event.stopPropagation()
                  setSearchText('')
                }
              }}
              aria-label="Search payment vouchers"
            />
          </label>
        )}
      </div>

      {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

      {isLoading ? (
        <p className="muted loading-text">Loading payment vouchers...</p>
      ) : (
        !errorMessage && (
          <SegmentedTabPanel idPrefix={DETAIL_TABS_ID_PREFIX} tabId={activeTab}>
            {activeTab === 'payment-vouchers' ? (
              <>
                <PaymentVoucherTable paymentVouchers={shownVouchers} emptyMessage={emptyMessage} />
                {limitsVoucherRows && hiddenVoucherCount > 0 && (
                  <button
                    type="button"
                    className="see-more-button"
                    onClick={() => setShownVoucherCount((count) => count + VOUCHERS_SHOWN_PER_STEP)}
                  >
                    See {pluralize(nextStepCount, 'more voucher', 'more vouchers')}
                    <span>{hiddenVoucherCount} left</span>
                    <ChevronDownIcon size={14} />
                  </button>
                )}
                {limitsVoucherRows && hiddenVoucherCount === 0 && shownVoucherCount > VOUCHERS_SHOWN_PER_STEP && (
                  <button
                    type="button"
                    className="see-more-button"
                    onClick={() => setShownVoucherCount(VOUCHERS_SHOWN_PER_STEP)}
                  >
                    Show less
                    <ChevronUpIcon size={14} />
                  </button>
                )}
              </>
            ) : (
              <PaymentVoucherGroupSummaryTable
                summaries={visibleSupplierSummaries}
                groupColumnLabel="Supplier"
                emptyMessage={emptyMessage}
              />
            )}
          </SegmentedTabPanel>
        )
      )}
    </>
  )

  const { firstApproval, payingAccount } = paymentVoucherList
  const waitingSeverity = getWaitingSeverity(paymentVoucherList.waitingSince)
  const isLate = waitingSeverity === 'overdue'
  // Tanggal dan lama menunggu di bawah nama orang yang membuat dokumen masuk ke antrean ini:
  // pembuatnya, atau yang melakukan first approval (second approval).
  const waitingLine = (
    <>
      {formatDateTime(paymentVoucherList.waitingSince)} ·{' '}
      <span className={isLate ? 'is-late' : undefined}>{formatWaitingTime(paymentVoucherList.waitingSince)}</span>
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
          aria-labelledby="pvl-drawer-title"
          tabIndex={-1}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header className="drawer-header">
            <div className="drawer-title-row">
              <div>
                <span className="hero-kicker">
                  <FileTextIcon size={14} />
                  {queue.documentName}
                  {queue.stageLabel && ` · ${queue.stageLabel}`}
                </span>
                <h2 id="pvl-drawer-title">{paymentVoucherList.plNumber}</h2>
              </div>
              <span className="status-pill">{queue.waitingStatusLabel}</span>
              <span className="spacer" />
              <button type="button" className="icon-button is-glass" onClick={onClose} aria-label="Close details">
                <XIcon />
              </button>
            </div>

            <dl className="drawer-facts">
              <div>
                <dt>{queue.shortName} date</dt>
                <dd>{formatDate(paymentVoucherList.plDate)}</dd>
              </div>
              <div>
                <dt>Created by</dt>
                <dd>
                  {paymentVoucherList.createdBy || '-'}
                  <small className="fact-subline">
                    {queue.hasFirstApproval ? formatDateTime(paymentVoucherList.createdAt) : waitingLine}
                  </small>
                </dd>
              </div>
              {queue.hasFirstApproval && (
                <div>
                  <dt>First approved by</dt>
                  <dd>
                    {firstApproval?.approvedBy || '-'}
                    <small className="fact-subline">{waitingLine}</small>
                  </dd>
                </div>
              )}
              {queue.hasPayingAccount && (
                <div>
                  <dt>Pay from</dt>
                  <dd>
                    {payingAccount ? (
                      <>
                        {payingAccount.name || payingAccount.accountNumber}
                        <small className="fact-subline">
                          {payingAccount.name && `${payingAccount.accountNumber} · `}
                          {payingAccount.currency}
                        </small>
                      </>
                    ) : (
                      <span className="is-faded">Not set</span>
                    )}
                  </dd>
                </div>
              )}
              {/* Payment List: total mengisi sisa baris kedua, di samping "Pay from". */}
              <div className={queue.hasPayingAccount ? 'fact-total is-double' : 'fact-total'}>
                <dt>Total amount</dt>
                <dd className="fact-amounts">
                  {/* Satu baris per mata uang: IDR di atas, USD di bawahnya. */}
                  <CurrencyTotalLines totals={totalsPerCurrency} />
                </dd>
              </div>
              <div className="is-wide">
                <dt>Description</dt>
                <dd>{paymentVoucherList.description || <span className="is-faded">No description</span>}</dd>
              </div>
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
              Cancel {queue.shortName}
            </button>
            <button type="button" className="button button-approve" onClick={() => onRequestAction('approve')}>
              <CheckIcon size={16} />
              Approve {queue.shortName}
            </button>
          </footer>
        </aside>
      </div>
    )
  }

  const voucherCount = isLoading || errorMessage ? paymentVoucherList.paymentVoucherCount : paymentVouchers.length

  return (
    <section className="pvl-detail-page" aria-labelledby="pvl-detail-title">
      <BackButton onClick={onClose} />

      <header className="pvl-detail-card">
        <div className="pvl-detail-head">
          <span className="pvl-detail-avatar" aria-hidden="true">
            {(paymentVoucherList.createdBy[0] ?? '?').toUpperCase()}
          </span>
          <div className="pvl-detail-heading">
            <h1 id="pvl-detail-title">{paymentVoucherList.plNumber}</h1>
            <div className="pvl-detail-tags">
              <span className="pvl-detail-status">{queue.waitingStatusLabel}</span>
              <span className={`pvl-card-age is-${waitingSeverity}`}>
                {isLate
                  ? `Late · ${pluralize(getWaitingDays(paymentVoucherList.waitingSince) ?? 0, 'day')}`
                  : formatWaitingTime(paymentVoucherList.waitingSince)}
              </span>
            </div>
          </div>
        </div>

        {paymentVoucherList.description && (
          <p className="pvl-detail-description">{paymentVoucherList.description}</p>
        )}

        <div className="pvl-detail-total">
          <div>
            <small>Total amount</small>
            <CurrencyTotalLines totals={totalsPerCurrency} />
          </div>
          <div className="is-right">
            <small>Vouchers</small>
            <b>{voucherCount}</b>
          </div>
        </div>

        <div className="pvl-detail-sub">
          <span className={isLate ? 'is-late' : undefined}>
            <CalendarIcon size={12} />
            {formatDate(paymentVoucherList.plDate)}
          </span>
          <span>Created by {paymentVoucherList.createdBy || '-'}</span>
        </div>

        {(payingAccount || firstApproval) && (
          <div className="pvl-detail-sub">
            {payingAccount && (
              <span>
                <WalletIcon size={12} />
                {formatPayingAccount(payingAccount)}
              </span>
            )}
            {firstApproval && <span>First approved by {firstApproval.approvedBy}</span>}
          </div>
        )}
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
