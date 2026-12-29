import type { CurrencyTotal, FtrLine } from './types'

/** Jumlah per mata uang dari baris-baris PO, urut kode mata uang. Baris tanpa angka itu (null) dilewati. */
export function sumLinesPerCurrency(lines: FtrLine[], amountOf: (line: FtrLine) => number | null): CurrencyTotal[] {
  const totals = new Map<string, number>()
  for (const line of lines) {
    const amount = amountOf(line)
    if (amount === null) continue
    totals.set(line.currency, (totals.get(line.currency) ?? 0) + amount)
  }
  return [...totals]
    .map(([currency, total]) => ({ currency, total }))
    .sort((first, second) => first.currency.localeCompare(second.currency))
}

/** "30" → "30%"; teks lain (sudah ada %, kosong) apa adanya. */
export function formatDownPaymentPercent(percent: string | null): string {
  const text = (percent ?? '').trim()
  if (text === '') return '-'
  return /^\d+(\.\d+)?$/.test(text) ? `${text}%` : text
}
