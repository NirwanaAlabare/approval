import { formatAmount, formatDate, getPaymentVoucherTypeLabel } from '../formatters'
import type { PaymentVoucherInList } from '../types'

interface PaymentVoucherTableProperties {
  paymentVouchers: PaymentVoucherInList[]
  /** Teks saat tidak ada baris, misalnya karena pencarian tidak menemukan apa pun. */
  emptyMessage: string
}

/** Tab "Payment vouchers" di panel detail: satu baris per voucher, urutan sesuai data dari backend. */
export function PaymentVoucherTable({ paymentVouchers, emptyMessage }: PaymentVoucherTableProperties) {
  return (
    <div className="table-wrapper is-card">
      <table className="data-table is-compact voucher-table">
        <thead>
          <tr>
            <th>Type</th>
            <th>Voucher number</th>
            <th>Supplier</th>
            <th className="column-number">Total</th>
          </tr>
        </thead>
        <tbody>
          {paymentVouchers.map((voucher, index) => (
            <tr key={`${voucher.pvNumber}-${index}`}>
              <td className="column-type">
                <span className={`type-badge is-${voucher.type.toLowerCase()}`}>
                  {getPaymentVoucherTypeLabel(voucher.type)}
                </span>
              </td>
              <td className="column-voucher-number">
                <b className="nowrap">{voucher.pvNumber}</b>
                <span className="cell-subtext">
                  {formatDate(voucher.pvDate)}
                  {/* Di HP kolom Type disembunyikan dan jenisnya tampil di sini, di samping tanggal. */}
                  <span className={`type-badge is-small is-${voucher.type.toLowerCase()} voucher-card-only`}>
                    {getPaymentVoucherTypeLabel(voucher.type)}
                  </span>
                </span>
              </td>
              <td className="column-supplier">
                {voucher.supplier || '-'}
                {voucher.description && <span className="cell-subtext">{voucher.description}</span>}
              </td>
              <td className="column-number column-total nowrap">
                <span className="currency-code">{voucher.currency}</span>
                <b className="amount">{formatAmount(voucher.total)}</b>
              </td>
            </tr>
          ))}
          {paymentVouchers.length === 0 && (
            <tr>
              <td colSpan={4} className="muted">
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
