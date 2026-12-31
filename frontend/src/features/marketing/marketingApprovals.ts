import type { MarketingApprovalId } from '@/features/approval'

import type { MarketingAction, MarketingStatus } from './types'

// ---------------------------------------------------------------------------
// Approval Costing dan Approval BOM, pengganti tab di http://.../nds/marketing/approval-center, dan Costing Unlock /
// BOM Unlock, pengganti tabel Request Unlock (Buka Kunci Costing / BOM) di halaman yang sama.
// Yang berbeda antara keempatnya (alamat API, judul, kolom) ditulis di sini; aturannya di backend
// (models/marketingApproval.go), sama persis dengan NDS.
// ---------------------------------------------------------------------------

export interface MarketingApprovalDefinition {
  /** Kode menu di User Role (approval_menus.code) dan kunci angka di /approval/overview. */
  id: MarketingApprovalId
  apiPath: string
  pagePath: string
  /** Judul halaman, sama dengan nama menunya. */
  title: string
  /** Nama dokumen, misalnya "Costing"; jamaknya cukup ditambah "s". */
  documentName: string
  /** true untuk BOM: detailnya BOM (bahan per worksheet), bukan Costing. */
  isBom: boolean
  /**
   * true untuk menu unlock: daftarnya dokumen Approved yang diminta staf untuk dibuka kuncinya (tanpa tab status),
   * dan aksinya hanya Unlock.
   */
  isUnlock: boolean
  /** Parameter alamat untuk dokumen yang detailnya terbuka, misalnya ?costing=9 (id dokumen). */
  openedDocumentParameter: string
  /** Label nomor dokumen, seperti di NDS: "Costing No" / "BOM No". */
  numberLabel: string
  heroDescription: string
  /** Contoh di kolom pencarian. */
  searchPlaceholder: string
  /** Teks kolom pencarian untuk pembaca layar. */
  searchLabel: string
  /** Penjelasan di kotak konfirmasi per aksi yang ada di menu ini. */
  confirmationTexts: Partial<Record<MarketingAction, string>>
}

export const COSTING_APPROVAL: MarketingApprovalDefinition = {
  id: 'costing-approval',
  apiPath: '/approval/costings',
  pagePath: '/approval/costing',
  title: 'Costing Approval',
  documentName: 'Costing',
  isBom: false,
  isUnlock: false,
  openedDocumentParameter: 'costing',
  numberLabel: 'Costing No',
  heroDescription:
    'Costings of the NDS Approval Center. Approve them so a Sales Order can be made, or return them to staff with a note.',
  searchPlaceholder: 'Search costing, buyer or style',
  searchLabel: 'Search costing number, worksheet, buyer, brand or style',
  confirmationTexts: {
    approve: 'The Costing will be Approved and locked, and it can be made into a Sales Order.',
    return: 'The Costing goes back to the staff to be fixed. After they save it, it waits for approval again.',
    cancel: 'The Costing will be Cancelled. A Costing that already has an active Sales Order is skipped.',
  },
}

export const BOM_APPROVAL: MarketingApprovalDefinition = {
  id: 'bom-approval',
  apiPath: '/approval/boms',
  pagePath: '/approval/bom',
  title: 'BOM Approval',
  documentName: 'BOM',
  isBom: true,
  isUnlock: false,
  openedDocumentParameter: 'bom',
  numberLabel: 'BOM No',
  heroDescription:
    'BOMs of the NDS Approval Center, one per worksheet. A BOM can be approved once its Costing is Approved and every material has an item and cons.',
  searchPlaceholder: 'Search BOM, worksheet or buyer',
  searchLabel: 'Search BOM number, worksheet, buyer, brand or style',
  confirmationTexts: {
    approve:
      'The BOM will be Approved and locked. BOMs whose Costing is not Approved, or with a material without item or cons, are skipped.',
    return: 'The BOM goes back to the staff to be fixed. After they save it, it waits for approval again.',
    cancel: 'The BOM will be Cancelled. A BOM whose materials are already ordered (PO) is skipped.',
  },
}

export const COSTING_UNLOCK: MarketingApprovalDefinition = {
  id: 'costing-unlock',
  apiPath: '/approval/costing-unlocks',
  pagePath: '/approval/costing-unlock',
  title: 'Costing Unlock',
  documentName: 'Costing',
  isBom: false,
  isUnlock: true,
  openedDocumentParameter: 'costing',
  numberLabel: 'Costing No',
  heroDescription:
    'Approved Costings the staff asked to unlock in NDS. Unlock one so they can change it; after they save it, it waits for approval again.',
  searchPlaceholder: 'Search costing, buyer or style',
  searchLabel: 'Search costing number, worksheet, buyer, brand or style',
  confirmationTexts: {
    unlock:
      'The Costing will be unlocked so the staff can change it. After they save the change, it waits for approval again.',
  },
}

export const BOM_UNLOCK: MarketingApprovalDefinition = {
  id: 'bom-unlock',
  apiPath: '/approval/bom-unlocks',
  pagePath: '/approval/bom-unlock',
  title: 'BOM Unlock',
  documentName: 'BOM',
  isBom: true,
  isUnlock: true,
  openedDocumentParameter: 'bom',
  numberLabel: 'BOM No',
  heroDescription:
    'Approved BOMs the staff asked to unlock in NDS, one per worksheet. Unlock one so they can change it; after they save it, it waits for approval again.',
  searchPlaceholder: 'Search BOM, worksheet or buyer',
  searchLabel: 'Search BOM number, worksheet, buyer, brand or style',
  confirmationTexts: {
    unlock:
      'The BOM will be unlocked so the staff can change it. After they save the change, it waits for approval again.',
  },
}

/** Tab status, urutannya sama dengan NDS. */
export const MARKETING_STATUS_TABS: { id: MarketingStatus; label: string; shortLabel: string }[] = [
  { id: 'awaiting', label: 'Awaiting Approval', shortLabel: 'Awaiting' },
  { id: 'return', label: 'Return to Staff', shortLabel: 'Returned' },
  { id: 'cancel', label: 'Cancel', shortLabel: 'Cancel' },
  { id: 'approved', label: 'Approved', shortLabel: 'Approved' },
  { id: 'unlocked', label: 'Unlocked', shortLabel: 'Unlocked' },
]

export const MARKETING_STATUS_LABELS: Record<MarketingStatus, string> = {
  awaiting: 'Awaiting Approval',
  return: 'Return to Staff',
  cancel: 'Cancel',
  approved: 'Approved',
  unlocked: 'Unlocked',
}

export const MARKETING_ACTION_LABELS: Record<MarketingAction, string> = {
  approve: 'Approve',
  return: 'Return to Staff',
  cancel: 'Cancel',
  unlock: 'Unlock',
}

/** Sama dengan batas di backend (MarketingDecideInput.Note). */
export const MARKETING_NOTE_MAX_LENGTH = 1000
