// Cara menampilkan tanggal, angka, dan tipe PV di halaman approval.

// Nama bulan ditulis sendiri supaya hasilnya selalu "10 Sep 2026" di browser mana pun
// (beberapa browser menulis "Sept" untuk locale en-GB).
const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Angka uang memakai format yang sama dengan aplikasi AP lama: 178,920,000.00
const amountFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Label tipe PV dalam bahasa Inggris. Tipe yang tidak ada di sini ditampilkan apa adanya. */
const PAYMENT_VOUCHER_TYPE_LABELS: Record<string, string> = {
  Biaya: 'Expense',
  SaldoAwal: 'Opening Balance',
}

/** Berapa hari sebuah dokumen boleh menunggu sebelum labelnya berubah warna. */
const DAYS_UNTIL_AGING = 3
const DAYS_UNTIL_OVERDUE = 8

export type WaitingSeverity = 'fresh' | 'aging' | 'overdue'

/** Ambil tahun, bulan, dan tanggal dari "2026-09-10" atau "2026-09-10 13:25:18". */
function readDateParts(dateText: string) {
  const [year, month, day] = dateText.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return null
  return { year, month, day }
}

/** "2026-09-10" atau "2026-09-10 13:25:18" menjadi "10 Sep 2026". */
export function formatDate(dateText: string | null): string {
  if (!dateText) return '-'

  const dateParts = readDateParts(dateText)
  if (!dateParts) return dateText

  return `${dateParts.day} ${SHORT_MONTH_NAMES[dateParts.month - 1]} ${dateParts.year}`
}

/** "2026-09-10 13:25:18" menjadi "10 Sep 2026, 13:25". */
export function formatDateTime(dateTimeText: string | null): string {
  if (!dateTimeText) return '-'

  const time = dateTimeText.slice(11, 16)
  return time ? `${formatDate(dateTimeText)}, ${time}` : formatDate(dateTimeText)
}

/** Sudah berapa hari sejak tanggal itu (0 = hari ini). null kalau tanggalnya kosong atau tidak terbaca. */
export function getWaitingDays(dateTimeText: string | null): number | null {
  if (!dateTimeText) return null

  const dateParts = readDateParts(dateTimeText)
  if (!dateParts) return null

  const startOfThatDay = new Date(dateParts.year, dateParts.month - 1, dateParts.day).getTime()
  const today = new Date()
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()

  return Math.max(0, Math.round((startOfToday - startOfThatDay) / 86_400_000))
}

/** Lama menunggu, misalnya "Today", "1 day", atau "12 days". */
export function formatWaitingTime(dateTimeText: string | null): string {
  const days = getWaitingDays(dateTimeText)
  if (days === null) return '-'

  return days === 0 ? 'Today' : pluralize(days, 'day')
}

/** Warna label lama menunggu: hijau (baru), kuning (mulai lama), merah (sudah terlalu lama). */
export function getWaitingSeverity(dateTimeText: string | null): WaitingSeverity {
  const days = getWaitingDays(dateTimeText) ?? 0

  if (days >= DAYS_UNTIL_OVERDUE) return 'overdue'
  if (days >= DAYS_UNTIL_AGING) return 'aging'
  return 'fresh'
}

/**
 * Dari tanggal mulai menunggu tiap dokumen: berapa yang sudah terlambat (label merah) dan berapa
 * yang baru masuk hari ini, untuk kartu di halaman Modules.
 */
export function countLateAndNew(waitingSinceDates: (string | null)[]) {
  return {
    lateCount: waitingSinceDates.filter((date) => getWaitingSeverity(date) === 'overdue').length,
    newTodayCount: waitingSinceDates.filter((date) => getWaitingDays(date) === 0).length,
  }
}

export function formatAmount(amount: number): string {
  return amountFormatter.format(amount)
}

/** Bagian 0-1 menjadi persen dengan satu angka desimal: "6.5%". Bagian yang sangat kecil menjadi "<0.1%". */
export function formatShare(share: number): string {
  const percent = share * 100
  if (percent > 0 && percent < 0.1) return '<0.1%'
  return `${percent.toFixed(1)}%`
}

/** Rekening pembayar menjadi "Bank Central Asia · 008-997-1979" (atau nomornya saja kalau tanpa nama). */
export function formatPayingAccount(account: { accountNumber: string; name: string }): string {
  return account.name ? `${account.name} · ${account.accountNumber}` : account.accountNumber
}

/** Tipe PV dari database ("SaldoAwal") menjadi label yang enak dibaca ("Opening Balance"). */
export function getPaymentVoucherTypeLabel(type: string): string {
  return PAYMENT_VOUCHER_TYPE_LABELS[type] ?? (type || '-')
}

/** "1 voucher", "2 vouchers". Bentuk jamak bisa diberikan sendiri kalau bukan sekadar ditambah "s". */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** Nomor warna avatar (0-5) yang selalu sama untuk nama yang sama. */
export function getAvatarTone(name: string): number {
  let sumOfCharacterCodes = 0
  for (const character of name) sumOfCharacterCodes += character.charCodeAt(0)
  return sumOfCharacterCodes % 6
}
