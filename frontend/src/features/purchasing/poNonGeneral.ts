import type { CurrencyTotal, PoNonGeneral, PoNonGeneralEvent, PoNonGeneralStatus, PoNonGeneralTab } from './types'

// ---------------------------------------------------------------------------
// Approval PO Non General, pengganti halaman NDS purchasing/po-approval (Manager) dan po-approval-director. Aturan
// approve / cancel / unlock (dan sinkron Signalbit-nya) ada di backend (models/poNonGeneralApproval.go), sama persis
// dengan NDS; di sini cara menampilkannya.
// ---------------------------------------------------------------------------

export interface PoNonGeneralApprovalDefinition {
  /** Kode menu di User Role (approval_menus.code) dan kunci angka di /approval/overview. */
  id: 'po-non-general-approval-manager' | 'po-non-general-approval-director'
  /** Tahap approval, sama dengan NDS. */
  stageName: 'Manager' | 'Director'
  apiPath: string
  pagePath: string
  title: string
  /** Nama menu ini di User Role, sama dengan approval_menus.name. */
  menuName: string
  heroDescription: string
  /** Kalimat di kotak konfirmasi approve: ke mana PO pergi setelah di-approve. */
  approveDescription: string
}

export const PO_NON_GENERAL_MANAGER_APPROVAL: PoNonGeneralApprovalDefinition = {
  id: 'po-non-general-approval-manager',
  stageName: 'Manager',
  apiPath: '/approval/po-non-general/manager',
  pagePath: '/approval/po-non-general-manager',
  title: 'PO Non General Manager',
  menuName: 'PO Non General Approval - Manager',
  heroDescription:
    'Production POs (per worksheet) waiting for the Manager, and approved POs whose maker asks to unlock them. Tick several to decide them in one go.',
  approveDescription: 'They go to the Director for the final approval.',
}

export const PO_NON_GENERAL_DIRECTOR_APPROVAL: PoNonGeneralApprovalDefinition = {
  id: 'po-non-general-approval-director',
  stageName: 'Director',
  apiPath: '/approval/po-non-general/director',
  pagePath: '/approval/po-non-general-director',
  title: 'PO Non General Director',
  menuName: 'PO Non General Approval - Director',
  heroDescription:
    'Production POs (per worksheet) already approved by a Manager. Review the items and costs, then approve or cancel them in one go.',
  approveDescription: 'They become Approved. When the Signalbit sync of NDS is on, they are sent to Signalbit too.',
}

/** Parameter alamat untuk PO yang detailnya terbuka, misalnya ?po=PO/1226/00002. */
export const OPENED_PO_NON_GENERAL_PARAMETER = 'po'

export interface PoNonGeneralTabDefinition {
  id: PoNonGeneralTab
  label: string
  shortLabel: string
  emptyText: string
}

/** Tab halaman, urutannya sama dengan NDS: Awaiting {tahap}, Cancelled, Approved, lalu Unlock Request (Manager). */
export function getPoNonGeneralTabs(
  approval: PoNonGeneralApprovalDefinition,
  canUnlock: boolean,
  listLimit: number,
): PoNonGeneralTabDefinition[] {
  const tabs: PoNonGeneralTabDefinition[] = [
    {
      id: 'waiting',
      label: `Awaiting ${approval.stageName}`,
      shortLabel: 'Waiting',
      emptyText: 'No PO is waiting for your approval.',
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      shortLabel: 'Cancelled',
      emptyText: `No PO is cancelled. The newest ${listLimit} are shown here.`,
    },
    {
      id: 'approved',
      label: 'Approved',
      shortLabel: 'Approved',
      emptyText: `No PO is approved yet. The newest ${listLimit} are shown here.`,
    },
  ]
  if (canUnlock) {
    tabs.push({
      id: 'unlock',
      label: 'Unlock requests',
      shortLabel: 'Unlock',
      emptyText: 'No approved PO is waiting to be unlocked.',
    })
  }
  return tabs
}

/** Tab yang PO-nya bisa dipilih dan aksi apa yang ada di sana. */
export function tabAllowsSelection(tab: PoNonGeneralTab): boolean {
  return tab === 'waiting' || tab === 'unlock'
}

/** Nama status sama dengan NDS (timeline NDS: Return to Staff, Cancelled). */
const STATUS_LABELS: Record<PoNonGeneralStatus, string> = {
  awaiting_manager: 'Awaiting Manager',
  awaiting_director: 'Awaiting Director',
  approved: 'Approved',
  cancel: 'Cancelled',
  return: 'Return to Staff',
}

export function getPoNonGeneralStatusLabel(status: string): string {
  return STATUS_LABELS[status as PoNonGeneralStatus] ?? status
}

/** "approved" = hijau, "waiting" = kuning, "returned" = oranye, "cancelled" = abu-abu. */
export type PoNonGeneralStatusTone = 'approved' | 'waiting' | 'returned' | 'cancelled'

export function getPoNonGeneralStatusTone(po: PoNonGeneral): PoNonGeneralStatusTone {
  if (po.status === 'approved') return 'approved'
  if (po.status === 'awaiting_manager' || po.status === 'awaiting_director') return 'waiting'
  if (po.status === 'return') return 'returned'
  return 'cancelled'
}

/** Total PO sebagai satu baris per mata uang (satu PO = satu mata uang). */
export function getPoNonGeneralTotals(po: PoNonGeneral): CurrencyTotal[] {
  return [{ currency: po.currency, total: po.total }]
}

/** Jumlah total per mata uang dari beberapa PO, untuk kotak konfirmasi. */
export function addPoNonGeneralTotals(pos: PoNonGeneral[]): CurrencyTotal[] {
  const totals = new Map<string, number>()
  for (const po of pos) totals.set(po.currency, (totals.get(po.currency) ?? 0) + po.total)
  return [...totals].map(([currency, total]) => ({ currency, total }))
}

/** PPN Other Cost yang dicentang PPN, sama dengan PoItemFormService::PPN_PERCENT di NDS (dan backend). */
export const OTHER_COST_PPN_PERCENT = 11

const percentFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/** "2 items · incl. PPN 11%". */
export function describePoNonGeneralTotal(po: PoNonGeneral): string {
  const itemCount = po.items.length === 1 ? '1 item' : `${po.items.length} items`
  return po.ppnRate ? `${itemCount} · incl. PPN ${percentFormatter.format(po.ppnRate)}%` : itemCount
}

export function formatPpnRate(rate: number): string {
  return percentFormatter.format(rate)
}

const quantityFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })

/** Qty sampai 4 angka di belakang koma, sama dengan tabel item NDS (qty kain bisa pecahan). */
export function formatPoQuantity(qty: number): string {
  return quantityFormatter.format(qty)
}

/** Supplier dan style dalam satu baris (kolom Supplier dan Style NDS). */
export function describePoNonGeneral(po: PoNonGeneral): string {
  return [po.supplier, po.styles].filter(Boolean).join(' · ')
}

/** "15 days · BPB": lama pembayaran dan dihitung dari apa, di bawah Payment Term. */
export function describePaymentDays(po: PoNonGeneral): string {
  const days = po.paymentDays ? `${po.paymentDays} ${po.paymentDays === '1' ? 'day' : 'days'}` : null
  return [days, po.paymentDayType].filter(Boolean).join(' · ')
}

/**
 * Teks yang dicari kotak cari, sama dengan kolom yang dicari NDS: No PO, Type, Supplier, Style, Payment Term, Notes,
 * Submitted By; ditambah worksheet dan nama barang.
 */
export function getPoNonGeneralSearchableText(po: PoNonGeneral): string {
  return [
    po.number,
    po.type,
    po.supplier,
    po.styles,
    po.paymentTerm,
    po.notes,
    po.submittedBy,
    po.submittedByUsername,
    ...po.items.flatMap((item) => [item.worksheet, item.name]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

/** Huruf pertama nama pembuat PO untuk kotak inisial. */
export function getPoNonGeneralSubmitterInitial(po: PoNonGeneral): string {
  return ((po.submittedBy || po.submittedByUsername || '?').trim()[0] ?? '?').toUpperCase()
}

/** Catatan panjang di timeline (daftar perubahan barang) dipotong, sama dengan NDS. */
const TIMELINE_NOTE_LINES = 5

/** Catatan timeline yang dipotong ke 5 baris; null kalau kosong (log lama menyimpan "true" sebagai catatan kosong). */
export function getTimelineNote(event: PoNonGeneralEvent): string | null {
  const text = (event.note ?? '').trim()
  if (!text || text === 'true') return null
  const lines = text.split('\n')
  if (lines.length <= TIMELINE_NOTE_LINES) return text
  const hiddenCount = lines.length - TIMELINE_NOTE_LINES
  return `${lines.slice(0, TIMELINE_NOTE_LINES).join('\n')}\n... and ${hiddenCount} more ${hiddenCount === 1 ? 'change' : 'changes'}`
}

/** Kalimat satu baris timeline, sama artinya dengan timeline PO NDS (po-timeline.js). */
export function describeTimelineEvent(event: PoNonGeneralEvent): string {
  const revision = event.revision ? ` (revision ${event.revision})` : ''
  switch (event.action) {
    case 'created':
      return 'Created the PO'
    case 'updated':
      return event.note === 'Disimpan tanpa perubahan.' ? 'Saved the PO without changes' : 'Changed the PO'
    case 'resubmitted':
      return `Submitted the PO again to ${getPoNonGeneralStatusLabel(event.to || 'awaiting_manager')}`
    case 'approved':
      return event.to === 'approved'
        ? 'Approved as Director, the PO is now Approved'
        : 'Approved as Manager, sent on to Awaiting Director'
    case 'returned':
      return `Returned the PO to the staff to be fixed${event.from === 'approved' ? revision : ''}`
    case 'unlock_requested':
      return 'Asked to unlock the PO'
    case 'unlocked':
      return `Unlocked the PO, back to the staff${revision}`
    case 'unlock_rejected':
      return 'Rejected the unlock request, the PO stays Approved'
    case 'cancelled':
      return 'Cancelled the PO'
    case 'sent':
      return 'Sent the PO to the supplier'
    case 'closed':
      return 'Closed the rest of an item'
    case 'reopened':
      return 'Opened the rest of an item again'
    default:
      return event.action.replace(/_/g, ' ')
  }
}

/** Warna titik timeline per aksi (kelas .mkt-timeline). */
export function getTimelineTone(action: string): string {
  switch (action) {
    case 'approved':
    case 'sent':
      return 'is-approved'
    case 'returned':
    case 'unlocked':
      return 'is-returned'
    case 'cancelled':
    case 'unlock_rejected':
      return 'is-cancelled'
    case 'unlock_requested':
    case 'resubmitted':
      return 'is-unlocked'
    default:
      return ''
  }
}
