import type { PaymentVoucherInList } from './types'

/** Total voucher untuk satu mata uang. */
export interface TotalPerCurrency {
  currency: string
  total: number
  voucherCount: number
}

/** Total satu kelompok dalam satu mata uang, ditambah bagiannya dari total PVL di mata uang yang sama. */
export interface GroupTotalPerCurrency extends TotalPerCurrency {
  /** 0-1. */
  shareOfList: number
}

/** Ringkasan voucher satu kelompok (satu supplier, atau satu profit center) di dalam satu PVL. */
export interface PaymentVoucherGroupSummary {
  groupKey: string
  groupName: string
  /** Sudah urut berdasarkan nomor PV. */
  paymentVoucherNumbers: string[]
  /** Kelompok bisa punya voucher dengan lebih dari satu mata uang, jadi totalnya dipisah per mata uang. */
  totalsPerCurrency: GroupTotalPerCurrency[]
  /**
   * Untuk mengurutkan "berdasarkan total" tanpa membandingkan IDR dengan USD secara langsung:
   * kelompok diurutkan per mata uang (mata uang utama PVL dulu), lalu nominalnya di mata uang itu.
   */
  sortCurrencyRank: number
  sortAmount: number
}

export type GroupSummarySortKey = 'name' | 'vouchers' | 'total'

export interface GroupSummarySort {
  key: GroupSummarySortKey
  direction: 'ascending' | 'descending'
}

const NATURAL_ORDER_COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/**
 * Menjumlahkan total voucher per mata uang, urut sesuai mata uang pertama kali muncul.
 * Voucher tanpa mata uang dihitung sebagai "-".
 */
export function sumTotalsPerCurrency(paymentVouchers: PaymentVoucherInList[]): TotalPerCurrency[] {
  const totals = new Map<string, TotalPerCurrency>()
  for (const voucher of paymentVouchers) {
    const currency = voucher.currency || '-'
    const current = totals.get(currency) ?? { currency, total: 0, voucherCount: 0 }
    totals.set(currency, { currency, total: current.total + voucher.total, voucherCount: current.voucherCount + 1 })
  }
  return [...totals.values()]
}

/** Nama di data lama kadang beda spasi atau huruf besar-kecil, jadi disamakan dulu sebelum dikelompokkan. */
function getGroupKey(groupName: string): string {
  return groupName.trim().replace(/\s+/g, ' ').toUpperCase()
}

/**
 * Satu baris per kelompok, misalnya `summarizePaymentVouchers(vouchers, (voucher) => voucher.supplier)`.
 * Urut nama A-Z; urutan lain lewat `sortGroupSummaries`.
 */
export function summarizePaymentVouchers(
  paymentVouchers: PaymentVoucherInList[],
  getGroupName: (voucher: PaymentVoucherInList) => string,
): PaymentVoucherGroupSummary[] {
  const listTotals = sumTotalsPerCurrency(paymentVouchers)
  const listTotalPerCurrency = new Map(listTotals.map(({ currency, total }) => [currency, total]))
  // Mata uang dengan voucher terbanyak dianggap mata uang utama PVL (urutan 0).
  const currencyRank = new Map(
    [...listTotals]
      .sort((first, second) => second.voucherCount - first.voucherCount)
      .map(({ currency }, rank) => [currency, rank]),
  )

  const vouchersPerGroup = new Map<string, PaymentVoucherInList[]>()
  for (const voucher of paymentVouchers) {
    const groupKey = getGroupKey(getGroupName(voucher))
    const vouchersOfGroup = vouchersPerGroup.get(groupKey)
    if (vouchersOfGroup) vouchersOfGroup.push(voucher)
    else vouchersPerGroup.set(groupKey, [voucher])
  }

  const summaries = [...vouchersPerGroup.entries()].map(([groupKey, vouchersOfGroup]) => {
    const totalsPerCurrency = sumTotalsPerCurrency(vouchersOfGroup).map((totalOfCurrency) => {
      const listTotal = listTotalPerCurrency.get(totalOfCurrency.currency) ?? 0
      return { ...totalOfCurrency, shareOfList: listTotal > 0 ? totalOfCurrency.total / listTotal : 0 }
    })

    // Kelompok dengan beberapa mata uang diurutkan memakai mata uangnya yang paling utama.
    const mainTotal = [...totalsPerCurrency].sort(
      (first, second) => (currencyRank.get(first.currency) ?? 0) - (currencyRank.get(second.currency) ?? 0),
    )[0]

    return {
      groupKey,
      groupName: getGroupName(vouchersOfGroup[0]).trim(),
      paymentVoucherNumbers: vouchersOfGroup.map((voucher) => voucher.pvNumber).sort(NATURAL_ORDER_COLLATOR.compare),
      totalsPerCurrency,
      sortCurrencyRank: currencyRank.get(mainTotal.currency) ?? 0,
      sortAmount: mainTotal.total,
    }
  })

  return sortGroupSummaries(summaries, { key: 'name', direction: 'ascending' })
}

/**
 * Mengurutkan ringkasan; kalau nilainya sama, diurutkan lagi berdasarkan nama A-Z.
 * Urutan "total" selalu mengelompokkan per mata uang (mata uang utama dulu); arah hanya membalik nominalnya.
 */
export function sortGroupSummaries(
  summaries: PaymentVoucherGroupSummary[],
  sort: GroupSummarySort,
): PaymentVoucherGroupSummary[] {
  const directionFactor = sort.direction === 'ascending' ? 1 : -1

  function compareByChosenColumn(first: PaymentVoucherGroupSummary, second: PaymentVoucherGroupSummary) {
    if (sort.key === 'vouchers') return first.paymentVoucherNumbers.length - second.paymentVoucherNumbers.length
    if (sort.key === 'total') return first.sortAmount - second.sortAmount
    return NATURAL_ORDER_COLLATOR.compare(first.groupName, second.groupName)
  }

  return [...summaries].sort(
    (first, second) =>
      (sort.key === 'total' ? first.sortCurrencyRank - second.sortCurrencyRank : 0) ||
      compareByChosenColumn(first, second) * directionFactor ||
      NATURAL_ORDER_COLLATOR.compare(first.groupName, second.groupName),
  )
}
