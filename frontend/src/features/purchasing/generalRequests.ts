import type { CurrencyTotal, GeneralRequest, GeneralRequestItem, GeneralRequestTab, MergedRequestItem } from './types'

// ---------------------------------------------------------------------------
// Approval General Request, pengganti halaman NDS general-request/approval. Aturan approve / reject ada di backend
// (models/generalRequestApproval.go), sama persis dengan NDS; di sini cara menampilkannya (tab, status, urgensi,
// penggabungan barang dan total), sama dengan halaman NDS-nya.
// ---------------------------------------------------------------------------

export const GENERAL_REQUEST_APPROVAL = {
  /** Kode menu di User Role (approval_menus.code) dan kunci angka di /approval/overview. */
  id: 'general-request-approval',
  apiPath: '/approval/general-requests',
  pagePath: '/approval/general-request',
  title: 'General Request',
  /** Nama menu ini di User Role, sama dengan approval_menus.name di NDS. */
  menuName: 'General Request Approval',
  /** Nama dokumen di teks jumlah ("3 requests"); jamaknya cukup ditambah "s". */
  documentName: 'request',
  heroDescription:
    'Requests that chose you as their approver. Review the items, then approve or reject them. Tick several to approve them in one go.',
} as const

/** Parameter alamat untuk request yang detailnya terbuka, misalnya ?request=GR/INFT/2612/0001. */
export const OPENED_GENERAL_REQUEST_PARAMETER = 'request'

/** Berapa hari ke belakang tab selain Waiting ditampilkan (sama dengan bawaan NDS). */
export const HISTORY_DAYS = 30

export const GENERAL_REQUEST_TABS: { id: GeneralRequestTab; label: string; shortLabel: string; emptyText: string }[] = [
  {
    id: 'waiting',
    label: 'Waiting for me',
    shortLabel: 'Waiting',
    emptyText: 'No requests are waiting for your approval.',
  },
  {
    id: 'approved',
    label: 'Approved',
    shortLabel: 'Approved',
    emptyText: `You have not approved any request in the last ${HISTORY_DAYS} days.`,
  },
  {
    id: 'rejected',
    label: 'Rejected',
    shortLabel: 'Rejected',
    emptyText: `No rejected requests in the last ${HISTORY_DAYS} days.`,
  },
  {
    id: 'cancelled',
    label: 'Cancelled',
    shortLabel: 'Cancelled',
    emptyText: `No requests were cancelled by their requester in the last ${HISTORY_DAYS} days.`,
  },
]

/** Status NDS (bahasa Indonesia) dalam bahasa Inggris. */
const STATUS_LABELS: Record<string, string> = {
  Draft: 'Draft',
  'Menunggu Approval': 'Waiting for approval',
  'Proses PO': 'PO in process',
  'Sudah PO': 'PO created',
  'Diterima Sebagian': 'Partly received',
  Selesai: 'Completed',
  Ditolak: 'Rejected',
  Dibatalkan: 'Cancelled',
}

const WAITING_STATUS = 'Menunggu Approval'

/** "approved" = hijau (Proses PO dan sesudahnya), "waiting" = kuning, "rejected" = merah, "cancelled" = abu-abu. */
export type StatusTone = 'approved' | 'waiting' | 'rejected' | 'cancelled'

/**
 * Label status untuk user ini, sama dengan label di kartu NDS: "Waiting for you" kalau ia masih bisa memutuskan,
 * "Waiting for the other approver" kalau ia sudah approve tapi approver lain belum.
 */
export function getStatusLabel(request: GeneralRequest): string {
  if (request.canDecide) return 'Waiting for you'
  if (request.status === WAITING_STATUS) return 'Waiting for the other approver'
  return STATUS_LABELS[request.status] ?? request.status
}

export function getStatusTone(request: GeneralRequest): StatusTone {
  if (request.status === WAITING_STATUS) return 'waiting'
  if (request.status === 'Ditolak') return 'rejected'
  if (request.status === 'Dibatalkan' || request.status === 'Draft') return 'cancelled'
  return 'approved'
}

export interface NeededDateUrgency {
  /** "overdue" = sudah lewat (merah), "soon" = hari ini sampai 3 hari lagi (oranye). */
  level: 'overdue' | 'soon'
  /** Teks pendek untuk label: "Overdue 2d", "Needed today", "3 days left". */
  text: string
  days: number
}

/** Selisih hari dari hari ini ke tanggal "YYYY-MM-DD" (negatif = sudah lewat). */
function daysFromToday(dateText: string): number | null {
  const [year, month, day] = dateText.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return null
  const today = new Date()
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.round((new Date(year, month - 1, day).getTime() - startOfToday) / 86_400_000)
}

/**
 * Label urgensi tanggal dibutuhkan, hanya untuk request yang masih menunggu (sama dengan NDS): sudah lewat, hari ini,
 * atau paling lama 3 hari lagi. null = tidak mendesak atau tanpa tanggal.
 */
export function getNeededDateUrgency(request: GeneralRequest): NeededDateUrgency | null {
  if (request.status !== WAITING_STATUS || !request.neededDate) return null
  const days = daysFromToday(request.neededDate)
  if (days === null) return null
  if (days < 0) return { level: 'overdue', text: `Overdue ${-days}d`, days }
  if (days === 0) return { level: 'soon', text: 'Needed today', days }
  if (days <= 3) return { level: 'soon', text: days === 1 ? '1 day left' : `${days} days left`, days }
  return null
}

/**
 * Barang yang sama (barang, satuan, tanggal butuh, mata uang dan harga sama) dari beberapa sub dept digabung jadi
 * satu baris dengan rincian per sub dept, sama dengan tabel di halaman approval NDS.
 */
export function mergeRequestItems(items: GeneralRequestItem[]): MergedRequestItem[] {
  const merged = new Map<string, MergedRequestItem>()
  for (const item of items) {
    const key = [item.itemId, item.unitId, item.neededDate, item.currencyId, item.price].join('|')
    const existing = merged.get(key)
    const part = { subDepartment: item.subDepartment || '-', qty: item.qty }
    if (existing) {
      existing.qty += item.qty
      existing.parts.push(part)
    } else {
      merged.set(key, { ...item, parts: [part] })
    }
  }
  return [...merged.values()]
}

/** Total perkiraan per mata uang (qty × harga), hanya barang yang berharga. Kosong = harga belum diisi. */
export function sumEstimatedTotals(items: GeneralRequestItem[]): CurrencyTotal[] {
  const totals = new Map<string, number>()
  for (const item of items) {
    if (item.price === null) continue
    const currency = item.currency ?? ''
    totals.set(currency, (totals.get(currency) ?? 0) + item.qty * item.price)
  }
  return [...totals].map(([currency, total]) => ({ currency, total }))
}

/** Jumlah total per mata uang dari beberapa request, untuk kotak konfirmasi approve sekaligus. */
export function addCurrencyTotals(totalsPerRequest: CurrencyTotal[][]): CurrencyTotal[] {
  const totals = new Map<string, number>()
  for (const { currency, total } of totalsPerRequest.flat()) {
    totals.set(currency, (totals.get(currency) ?? 0) + total)
  }
  return [...totals].map(([currency, total]) => ({ currency, total }))
}

/** Teks yang dicari kotak cari: nomor, departemen, pemohon (nama dan username), nama barang dan catatan (NDS). */
export function getSearchableText(request: GeneralRequest): string {
  return [
    request.number,
    request.department,
    request.requester,
    request.requesterUsername,
    ...request.items.map((item) => item.name),
    request.notes,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

const quantityFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/** Qty tanpa ".00" (qty General Request bilangan bulat), seperti angka di NDS: "1,000". */
export function formatQuantity(qty: number): string {
  return quantityFormatter.format(qty)
}

/** Huruf pertama nama pemohon untuk kotak inisial. */
export function getRequesterInitial(request: GeneralRequest): string {
  return (request.requester.trim()[0] ?? '?').toUpperCase()
}
