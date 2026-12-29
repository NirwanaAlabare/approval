// Potongan kecil yang dipakai di daftar dan detail FTR (markup sama dengan antrean Finance).

import { formatAmount } from '@/features/approval'

import type { CurrencyTotal } from '../types'

/** Total per mata uang, satu baris per mata uang, rata kanan. */
export function CurrencyTotalLines({ totals }: { totals: CurrencyTotal[] }) {
  if (totals.length === 0) return <span className="text-empty">-</span>

  return (
    <>
      {totals.map(({ currency, total }) => (
        <span key={currency} className="amount-line">
          {currency && <span className="currency-code">{currency}</span>}
          <b className="amount">{formatAmount(total)}</b>
        </span>
      ))}
    </>
  )
}

/** FTR DP: jumlah DP yang diminta, kecil di bawah total PO ("DP IDR 2,535,000"). */
export function DownPaymentLines({ totals }: { totals: CurrencyTotal[] }) {
  return (
    <>
      {totals.map(({ currency, total }) => (
        <small key={currency} className="ftr-dp-line">
          DP {currency} {formatAmount(total)}
        </small>
      ))}
    </>
  )
}
