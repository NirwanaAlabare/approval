import type { FinanceApprovalId } from '@/features/approval'

// ---------------------------------------------------------------------------
// Menu approval Finance tambahan, pengganti halaman approval di ap_dev/module/AP. Semuanya memakai satu set halaman
// (FinanceApprovalBoard); yang berbeda antar-menu (alamat, judul, tab tipe, kalimat) ditulis di sini. Data dan
// aturannya di backend (models/finance*.go), sama dengan halaman PHP-nya.
// ---------------------------------------------------------------------------

export interface FinanceApprovalDefinition {
  /** Kode menu di User Role (approval_menus.code), kunci angka di /approval/overview, dan {kind} di alamat API. */
  id: FinanceApprovalId
  apiPath: string
  pagePath: string
  /** Judul halaman, misalnya "Payment Voucher AP". */
  title: string
  /** Tahap approval sebagai pil kecil, misalnya "First approval". */
  stageLabel?: string
  /** Nama menu ini di User Role, sama dengan approval_menus.name di NDS. Disebut di pesan "belum punya akses". */
  menuName: string
  /** Nama satu dokumen dan jamaknya, misalnya "PV" / "PVs". */
  documentName: string
  pluralDocumentName: string
  /** Judul kolom pihak dokumen ("Supplier", "Customer"); kosong kalau dokumennya tidak punya. */
  partyLabel: string
  /** Judul kolom tanggal dokumen, misalnya "PV date". */
  dateLabel: string
  /** Judul kolom tipe dokumen ("Type", "Reference"). */
  typeLabel: string
  /**
   * Tab per tipe di atas daftar (sama dengan filter Type di halaman PHP). Kosong = tanpa tab; tipenya tampil di kolom
   * kecil daftar.
   */
  typeTabs: { type: string; shortLabel?: string }[]
  /** Payment voucher: kolom kecil daftar berisi jatuh tempo (merah kalau sudah lewat, kuning kalau 7 hari lagi). */
  hasDueDate: boolean
  heroDescription: string
  searchPlaceholder: string
  /** Penjelasan di kotak konfirmasi. */
  approveConfirmationText: string
  cancelConfirmationText: string
  /** false kalau halaman PHP-nya tidak punya tombol Cancel (Payment Regular). */
  canCancel: boolean
}

const PAYMENT_VOUCHER_TABS = [
  { type: 'Regular', shortLabel: 'Reg' },
  { type: 'Installment', shortLabel: 'Inst' },
  { type: 'DP' },
  { type: 'CBD' },
  { type: 'Saldo Awal', shortLabel: 'Saldo' },
]

const PAYMENT_VOUCHER_CANCEL_TEXT =
  'The status will change to Cancel and the BPBs or FTRs of the voucher can be invoiced again. Cancelling an installment cancels the whole voucher with all its installments.'

function financeApproval(
  id: FinanceApprovalId,
  definition: Omit<FinanceApprovalDefinition, 'id' | 'apiPath' | 'pagePath'>,
): FinanceApprovalDefinition {
  return { id, apiPath: `/approval/finance/${id}`, pagePath: `/approval/${id}`, ...definition }
}

export const PAYMENT_REGULAR_APPROVAL = financeApproval('payment-regular', {
  title: 'Payment Regular',
  menuName: 'Payment Regular',
  documentName: 'Payment',
  pluralDocumentName: 'Payments',
  partyLabel: 'Supplier',
  dateLabel: 'Payment date',
  typeLabel: 'Type',
  typeTabs: [],
  hasDueDate: false,
  heroDescription:
    'Draft payments of list payments waiting for your approval. Open one to review its journal, or tick several to approve them in one go.',
  searchPlaceholder: 'Search payment, supplier or LP',
  approveConfirmationText: 'The status will change to Approved.',
  cancelConfirmationText: '',
  canCancel: false,
})

export const PAYMENT_VOUCHER_AP_FIRST_APPROVAL = financeApproval('payment-voucher-ap-first', {
  title: 'Payment Voucher AP',
  stageLabel: 'First approval',
  menuName: 'Payment Voucher AP (First Approval)',
  documentName: 'PV',
  pluralDocumentName: 'PVs',
  partyLabel: 'Supplier',
  dateLabel: 'PV date',
  typeLabel: 'Type',
  typeTabs: PAYMENT_VOUCHER_TABS,
  hasDueDate: true,
  heroDescription:
    'Draft supplier payment vouchers waiting for the first approval. Open one to review its BPBs, or tick several to approve them in one go.',
  searchPlaceholder: 'Search PV, supplier or invoice',
  approveConfirmationText: 'The status will change to First Approved, ready for the second approval.',
  cancelConfirmationText: PAYMENT_VOUCHER_CANCEL_TEXT,
  canCancel: true,
})

export const PAYMENT_VOUCHER_AP_SECOND_APPROVAL = financeApproval('payment-voucher-ap-second', {
  title: 'Payment Voucher AP',
  stageLabel: 'Second approval',
  menuName: 'Payment Voucher AP (Second Approval)',
  documentName: 'PV',
  pluralDocumentName: 'PVs',
  partyLabel: 'Supplier',
  dateLabel: 'PV date',
  typeLabel: 'Type',
  typeTabs: PAYMENT_VOUCHER_TABS.filter((tab) => tab.type !== 'DP' && tab.type !== 'CBD'),
  hasDueDate: true,
  heroDescription:
    'First approved supplier payment vouchers waiting for you. DP and CBD vouchers get their second approval in Payment Voucher Expense.',
  searchPlaceholder: 'Search PV, supplier or invoice',
  approveConfirmationText: 'The status will change to Second Approved and the PV is posted to the AP card.',
  cancelConfirmationText: PAYMENT_VOUCHER_CANCEL_TEXT,
  canCancel: true,
})

export const PAYMENT_VOUCHER_EXPENSE_APPROVAL = financeApproval('payment-voucher-expense', {
  title: 'Payment Voucher Expense',
  menuName: 'Payment Voucher Expense',
  documentName: 'PV',
  pluralDocumentName: 'PVs',
  partyLabel: 'Supplier',
  dateLabel: 'PV date',
  typeLabel: 'Type',
  typeTabs: [{ type: 'Biaya' }, { type: 'DP' }, { type: 'CBD' }],
  hasDueDate: true,
  heroDescription:
    'Draft expense vouchers, and DP and CBD vouchers waiting for their second approval. Open one to review its lines.',
  searchPlaceholder: 'Search PV, supplier or document',
  approveConfirmationText:
    'An expense voucher changes to Approved; a DP or CBD voucher changes to Second Approved.',
  cancelConfirmationText:
    'The status will change to Cancel. The memo of an expense voucher becomes available again; the FTRs of a DP or CBD voucher can be invoiced again.',
  canCancel: true,
})

export const INCOMING_BANK_APPROVAL = financeApproval('incoming-bank', {
  title: 'Incoming Bank',
  menuName: 'Incoming Bank',
  documentName: 'Transaction',
  pluralDocumentName: 'Transactions',
  partyLabel: 'Customer',
  dateLabel: 'Date',
  typeLabel: 'Reference',
  typeTabs: [],
  hasDueDate: false,
  heroDescription:
    'Draft incoming bank transactions waiting for your approval. Open one to review its journal, or tick several to approve them in one go.',
  searchPlaceholder: 'Search number, customer or bank',
  approveConfirmationText: 'The transaction and its journal will change to Approved.',
  cancelConfirmationText:
    'The status will change to Cancel and its journal moves to the cancelled journal. Outgoing bank documents it used become available again.',
  canCancel: true,
})

export const OUTGOING_BANK_APPROVAL = financeApproval('outgoing-bank', {
  title: 'Outgoing Bank',
  menuName: 'Outgoing Bank',
  documentName: 'Transaction',
  pluralDocumentName: 'Transactions',
  partyLabel: 'Supplier',
  dateLabel: 'Date',
  typeLabel: 'Reference',
  typeTabs: [],
  hasDueDate: false,
  heroDescription:
    'Draft outgoing bank transactions waiting for your approval. Open one to review its journal, or tick several to approve them in one go.',
  searchPlaceholder: 'Search number, supplier or bank',
  approveConfirmationText: 'The transaction and its journal will change to Approved.',
  cancelConfirmationText:
    'The status will change to Cancel and its journal is reversed. The payment vouchers, list payments and memos it paid become open again.',
  canCancel: true,
})

export const PETTY_CASH_IN_APPROVAL = financeApproval('petty-cash-in', {
  title: 'Petty Cash In',
  menuName: 'Petty Cash In',
  documentName: 'Transaction',
  pluralDocumentName: 'Transactions',
  partyLabel: '',
  dateLabel: 'Date',
  typeLabel: 'Reference',
  typeTabs: [],
  hasDueDate: false,
  heroDescription:
    'Draft petty cash receipts waiting for your approval. Open one to review its lines, or tick several to approve them in one go.',
  searchPlaceholder: 'Search number, account or description',
  approveConfirmationText: 'The transaction and its journal will change to Approved.',
  cancelConfirmationText: 'The status will change to Cancel and its journal moves to the cancelled journal.',
  canCancel: true,
})

export const PETTY_CASH_OUT_APPROVAL = financeApproval('petty-cash-out', {
  title: 'Petty Cash Out',
  menuName: 'Petty Cash Out',
  documentName: 'Transaction',
  pluralDocumentName: 'Transactions',
  partyLabel: 'Supplier',
  dateLabel: 'Date',
  typeLabel: 'Reference',
  typeTabs: [],
  hasDueDate: false,
  heroDescription:
    'Draft petty cash payments waiting for your approval. Open one to review its lines, or tick several to approve them in one go.',
  searchPlaceholder: 'Search number, supplier or description',
  approveConfirmationText: 'The transaction and its journal will change to Approved.',
  cancelConfirmationText: 'The status will change to Cancel and its journal moves to the cancelled journal.',
  canCancel: true,
})

/** Semua menu, urut seperti di grup Finance. */
export const FINANCE_APPROVALS: FinanceApprovalDefinition[] = [
  PAYMENT_REGULAR_APPROVAL,
  PAYMENT_VOUCHER_AP_FIRST_APPROVAL,
  PAYMENT_VOUCHER_AP_SECOND_APPROVAL,
  PAYMENT_VOUCHER_EXPENSE_APPROVAL,
  INCOMING_BANK_APPROVAL,
  OUTGOING_BANK_APPROVAL,
  PETTY_CASH_IN_APPROVAL,
  PETTY_CASH_OUT_APPROVAL,
]

/** Parameter alamat untuk dokumen yang detailnya terbuka, misalnya ?doc=BK/BCA1979/NAG/0926/00049. */
export const OPENED_FINANCE_DOCUMENT_PARAMETER = 'doc'

/** Tab "semua tipe" di atas daftar. */
export const ALL_TYPES_TAB = 'all'
