import { useMemo, useState } from 'react'

import { ChevronUpIcon } from '@/components/icons'

import { useApprovalQueueDefinition } from '../approvalQueues'
import { formatAmount, formatShare } from '../formatters'
import {
  sortGroupSummaries,
  type GroupSummarySort,
  type GroupSummarySortKey,
  type PaymentVoucherGroupSummary,
} from '../paymentVoucherSummaries'

/** Arah pertama saat sebuah kolom diklik: nama A-Z, angka dari yang terbesar. */
const FIRST_SORT_DIRECTION: Record<GroupSummarySortKey, GroupSummarySort['direction']> = {
  name: 'ascending',
  vouchers: 'descending',
  total: 'descending',
}

interface PaymentVoucherGroupSummaryTableProperties {
  summaries: PaymentVoucherGroupSummary[]
  /** Judul kolom pertama, misalnya "Supplier" atau "Profit center". */
  groupColumnLabel: string
  emptyMessage: string
}

/**
 * Tab ringkasan di panel detail: satu baris per supplier (atau profit center) dengan nomor PV,
 * jumlah voucher, total per mata uang, dan bagiannya dari total dokumen. Klik judul kolom untuk mengurutkan.
 */
export function PaymentVoucherGroupSummaryTable({
  summaries,
  groupColumnLabel,
  emptyMessage,
}: PaymentVoucherGroupSummaryTableProperties) {
  const { shortName } = useApprovalQueueDefinition()
  const [sort, setSort] = useState<GroupSummarySort>({ key: 'name', direction: 'ascending' })
  const sortedSummaries = useMemo(() => sortGroupSummaries(summaries, sort), [summaries, sort])

  function sortBy(key: GroupSummarySortKey) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'ascending' ? 'descending' : 'ascending' }
        : { key, direction: FIRST_SORT_DIRECTION[key] },
    )
  }

  function renderSortableHeader(key: GroupSummarySortKey, label: string, className?: string, title?: string) {
    const isSortedHere = sort.key === key
    return (
      <th className={className} aria-sort={isSortedHere ? sort.direction : 'none'}>
        <button
          type="button"
          className={isSortedHere ? `sort-button is-${sort.direction}` : 'sort-button'}
          onClick={() => sortBy(key)}
          title={title}
        >
          {label}
          <ChevronUpIcon size={13} />
        </button>
      </th>
    )
  }

  return (
    <div className="table-wrapper is-card">
      <table className="data-table is-compact summary-table">
        <thead>
          <tr>
            {renderSortableHeader('name', groupColumnLabel)}
            {renderSortableHeader('vouchers', 'Vouchers', 'column-center')}
            {renderSortableHeader(
              'total',
              `Total · share of ${shortName}`,
              'column-number',
              'Sorts by amount within each currency, main currency first',
            )}
          </tr>
        </thead>
        <tbody>
          {sortedSummaries.map((summary) => (
            <tr key={summary.groupKey}>
              <td className="column-group">
                <b>{summary.groupName || '-'}</b>
                <span className="cell-subtext voucher-number-list">{summary.paymentVoucherNumbers.join(' · ')}</span>
              </td>
              <td className="column-center column-vouchers">
                <span className="count-badge">{summary.paymentVoucherNumbers.length}</span>
              </td>
              <td className="column-number column-total nowrap">
                {summary.totalsPerCurrency.map(({ currency, total, shareOfList }) => (
                  <span key={currency} className="amount-with-share">
                    <span className="amount-line">
                      <span className="currency-code">{currency}</span>
                      <b className="amount">{formatAmount(total)}</b>
                    </span>
                    <ShareMeter share={shareOfList} currency={currency} />
                  </span>
                ))}
              </td>
            </tr>
          ))}
          {sortedSummaries.length === 0 && (
            <tr>
              <td colSpan={3} className="muted">
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/** Batang kecil + persen: seberapa besar bagian ini dari total dokumen di mata uang yang sama. */
function ShareMeter({ share, currency }: { share: number; currency: string }) {
  const { shortName } = useApprovalQueueDefinition()

  return (
    <span className="share-meter" title={`${formatShare(share)} of this ${shortName}'s ${currency} total`}>
      <span className="share-meter-track">
        <span className="share-meter-fill" style={{ width: `${Math.min(100, share * 100)}%` }} />
      </span>
      <span className="share-meter-value">{formatShare(share)}</span>
    </span>
  )
}
