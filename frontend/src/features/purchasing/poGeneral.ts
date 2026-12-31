import type { CurrencyTotal, PoGeneral, PoGeneralTab } from './types'

// ---------------------------------------------------------------------------
// Approval PO General, pengganti halaman NDS purchase-order/general/approval/manager dan /director. Aturan approve /
// return (dan kiriman ke Signalbit saat Director approve) ada di backend (models/poGeneralApproval.go), sama persis
// dengan NDS; di sini cara menampilkannya.
// ---------------------------------------------------------------------------

export interface PoGeneralApprovalDefinition {
  /** Kode menu di User Role (approval_menus.code) dan kunci angka di /approval/overview. */
  id: 'po-general-approval-manager' | 'po-general-approval-director'
  /** Tahap approval, sama dengan NDS. */
  stageName: 'Manager' | 'Director'
  apiPath: string
  pagePath: string
  title: string
  /** Nama menu ini di User Role, sama dengan approval_menus.name di NDS. */
  menuName: string
  heroDescription: string
  /** Kalimat di kotak konfirmasi approve: ke mana PO pergi setelah di-approve. */
  approveDescription: string
}

export const PO_GENERAL_MANAGER_APPROVAL: PoGeneralApprovalDefinition = {
  id: 'po-general-approval-manager',
  stageName: 'Manager',
  apiPath: '/approval/po-general/manager',
  pagePath: '/approval/po-general-manager',
  title: 'PO General Manager',
  menuName: 'PO General Approval - Manager',
  heroDescription:
    'PO Generals submitted by Purchasing that wait for the Manager. Review the items, then approve or return them. Tick several to approve them in one go.',
  approveDescription: 'They go to the Director for the final approval.',
}

export const PO_GENERAL_DIRECTOR_APPROVAL: PoGeneralApprovalDefinition = {
  id: 'po-general-approval-director',
  stageName: 'Director',
  apiPath: '/approval/po-general/director',
  pagePath: '/approval/po-general-director',
  title: 'PO General Director',
  menuName: 'PO General Approval - Director',
  heroDescription:
    'PO Generals already approved by a Manager. Review the items, then approve or return them. Tick several to approve them in one go.',
  approveDescription:
    'They become Approved and can be received. When the Signalbit sync of NDS is on, they are saved to Signalbit too.',
}

/** Parameter alamat untuk PO yang detailnya terbuka, misalnya ?po=PO/GEN/NAG/2612/00002. */
export const OPENED_PO_PARAMETER = 'po'

export interface PoGeneralTabDefinition {
  id: PoGeneralTab
  label: string
  shortLabel: string
  emptyText: string
}

/** Tab halaman, sama dengan NDS: Awaiting {tahap} dan My Approval History (dibatasi PO terbaru). */
export function getPoGeneralTabs(
  approval: PoGeneralApprovalDefinition,
  historyLimit: number,
): PoGeneralTabDefinition[] {
  return [
    {
      id: 'waiting',
      label: `Awaiting ${approval.stageName}`,
      shortLabel: 'Waiting',
      emptyText: 'No PO is waiting for your approval.',
    },
    {
      id: 'history',
      label: 'My approval history',
      shortLabel: 'History',
      emptyText: `You have not approved any PO as ${approval.stageName} yet. The newest ${historyLimit} are shown here.`,
    },
  ]
}

/** "approved" = hijau, "waiting" = kuning, "returned" = oranye, "cancelled" = abu-abu. */
export type PoGeneralStatusTone = 'approved' | 'waiting' | 'returned' | 'cancelled'

export function getPoStatusTone(po: PoGeneral): PoGeneralStatusTone {
  if (po.status === 'Approved') return 'approved'
  if (po.status === 'Awaiting Manager' || po.status === 'Awaiting Director') return 'waiting'
  if (po.status === 'Returned') return 'returned'
  return 'cancelled'
}

/** Status untuk dibaca: sama dengan NDS, hanya "Cancel" jadi "Cancelled". */
export function getPoStatusLabel(po: PoGeneral): string {
  return po.status === 'Cancel' ? 'Cancelled' : po.status
}

/** Total PO sebagai satu baris per mata uang (satu PO = satu mata uang). */
export function getPoTotals(po: PoGeneral): CurrencyTotal[] {
  return [{ currency: po.currency, total: po.total }]
}

/** Jumlah total per mata uang dari beberapa PO, untuk kotak konfirmasi approve sekaligus. */
export function addPoTotals(pos: PoGeneral[]): CurrencyTotal[] {
  const totals = new Map<string, number>()
  for (const po of pos) totals.set(po.currency, (totals.get(po.currency) ?? 0) + po.total)
  return [...totals].map(([currency, total]) => ({ currency, total }))
}

/** "1 item · incl. PPN 11%", sama dengan keterangan di bawah Total NDS. */
export function describePoTotal(po: PoGeneral): string {
  const itemCount = po.items.length === 1 ? '1 item' : `${po.items.length} items`
  return po.ppnRate ? `${itemCount} · incl. PPN ${formatPercent(po.ppnRate)}%` : itemCount
}

const percentFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

export function formatPercent(rate: number): string {
  return percentFormatter.format(rate)
}

/** Supplier dan departemen dalam satu baris. */
export function describePo(po: PoGeneral): string {
  return [po.supplier, po.departments.join(', ')].filter(Boolean).join(' · ')
}

/** Teks yang dicari kotak cari, sama dengan Search By NDS: No PO, Supplier, Department dan Item. */
export function getSearchableText(po: PoGeneral): string {
  return [po.number, po.supplier, ...po.departments, ...po.items.map((item) => item.name)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

/** Huruf pertama nama pembuat PO untuk kotak inisial. */
export function getSubmitterInitial(po: PoGeneral): string {
  return ((po.submittedBy || po.submittedByUsername || '?').trim()[0] ?? '?').toUpperCase()
}
