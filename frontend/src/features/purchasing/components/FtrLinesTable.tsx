import { formatAmount, formatDate } from '@/features/approval'

import { formatDownPaymentPercent } from '../ftrSummaries'
import type { FtrLine } from '../types'

interface FtrLinesTableProperties {
  lines: FtrLine[]
  isDownPayment: boolean
}

/**
 * PO di dalam satu FTR, kolomnya sama dengan detail di halaman PHP: FTR CBD No PO, Tgl PO, No PI, Curr, SubTotal,
 * Tax, Total; FTR DP No PO, Tgl PO, No PI, Curr, Total PO, DP (%), DP Amount, Balance. Tanggal PO di bawah nomornya,
 * persen DP di bawah jumlahnya. Di tablet PI dan Curr pindah ke bawah nomor PO; di HP tiap PO jadi satu kartu dengan
 * angka berlabel satu per baris (tanpa geser ke samping, angka besar tidak terpotong).
 */
export function FtrLinesTable({ lines, isDownPayment }: FtrLinesTableProperties) {
  const columnCount = 6

  return (
    <div className="table-wrapper is-card">
      <table className="data-table is-compact ftr-line-table">
        <thead>
          <tr>
            <th>PO number</th>
            <th className="column-pi">PI number</th>
            <th className="column-currency">Curr</th>
            {isDownPayment ? (
              <>
                <th className="column-number">Total PO</th>
                <th className="column-number">DP amount</th>
                <th className="column-number">Balance</th>
              </>
            ) : (
              <>
                <th className="column-number">Subtotal</th>
                <th className="column-number">Tax</th>
                <th className="column-number">Total</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={`${line.poNumber}-${line.piNumber}-${line.currency}-${index}`}>
              <td className="column-po">
                <b className="nowrap">{line.poNumber || '-'}</b>
                <span className="cell-subtext">
                  {formatDate(line.poDate)}
                  {/* Tablet dan HP: kolom PI dan Curr disembunyikan, isinya tampil di sini. */}
                  <span className="ftr-card-only">
                    {line.piNumber && ` · PI ${line.piNumber}`}
                    {line.currency && ` · ${line.currency}`}
                  </span>
                </span>
              </td>
              <td className="column-pi">{line.piNumber || '-'}</td>
              <td className="column-currency">{line.currency || '-'}</td>
              {isDownPayment ? (
                <>
                  <td className="column-number nowrap" data-label="Total PO">
                    <span className="ftr-amount">{formatAmount(line.total)}</span>
                  </td>
                  <td className="column-number nowrap" data-label="DP amount">
                    <b className="amount ftr-amount">{formatAmount(line.downPayment ?? 0)}</b>
                    <span className="cell-subtext">{formatDownPaymentPercent(line.downPaymentPercent)}</span>
                  </td>
                  <td className="column-number nowrap" data-label="Balance">
                    <span className="ftr-amount">{formatAmount(line.balance ?? 0)}</span>
                  </td>
                </>
              ) : (
                <>
                  <td className="column-number nowrap" data-label="Subtotal">
                    <span className="ftr-amount">{formatAmount(line.subtotal ?? 0)}</span>
                  </td>
                  <td className="column-number nowrap" data-label="Tax">
                    <span className="ftr-amount">{formatAmount(line.tax ?? 0)}</span>
                  </td>
                  <td className="column-number nowrap" data-label="Total">
                    <b className="amount ftr-amount">{formatAmount(line.total)}</b>
                  </td>
                </>
              )}
            </tr>
          ))}
          {lines.length === 0 && (
            <tr>
              <td colSpan={columnCount} className="muted">
                This FTR has no PO lines.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
