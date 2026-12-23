// Potongan kecil yang dipakai di kartu antrean dan halaman detail approval.

import { formatAmount } from '../formatters'
import type { CurrencyTotal } from '../types'

/** Total per mata uang, satu baris per mata uang, rata kanan. */
export function CurrencyTotalLines({ totals }: { totals: CurrencyTotal[] }) {
  if (totals.length === 0) return <span className="text-empty">-</span>

  return (
    <>
      {totals.map(({ currency, total }) => (
        <span key={currency} className="amount-line">
          <span className="currency-code">{currency}</span>
          <b className="amount">{formatAmount(total)}</b>
        </span>
      ))}
    </>
  )
}

