// Potongan kecil yang dipakai di daftar dan detail Finance (markup sama dengan antrean Finance).

import { formatAmount, formatDate } from '@/features/approval'

import { getDueSeverity } from '../financeFormat'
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

/** Jatuh tempo dengan warnanya; "-" kalau tidak ada. */
export function DueDate({ dueDate }: { dueDate: string | null }) {
  if (!dueDate) return <span className="text-empty">-</span>

  const severity = getDueSeverity(dueDate)
  return (
    <span className={`fin-due is-${severity}`} title={severity === 'overdue' ? 'Due date passed' : undefined}>
      {formatDate(dueDate)}
    </span>
  )
}
