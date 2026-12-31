import { createContext, useContext } from 'react'

// ---------------------------------------------------------------------------
// Jenis-jenis antrean approval. Semua halaman approval memakai komponen yang sama;
// yang berbeda (alamat API, judul, singkatan, teks konfirmasi) ditulis di sini.
// Untuk antrean baru: tambahkan definisinya di sini dan di backend (models/listApproval.go),
// lalu buat halamannya di pages/ dan menunya di layouts/moduleGroups.ts.
// ---------------------------------------------------------------------------

/** Sama dengan ID antrean di backend (ListApprovalKind.ID). */
export type ApprovalQueueId = 'payment-voucher-list' | 'payment-list-first' | 'payment-list-second'

export interface ApprovalQueueDefinition {
  id: ApprovalQueueId
  /** Alamat API antrean ini di backend (tanpa awalan /api). */
  apiPath: string
  /** Alamat halaman antrean ini di aplikasi. */
  pagePath: string
  /** Judul halaman, misalnya "Payment List". */
  title: string
  /** Tahap approval kalau ada lebih dari satu, misalnya "Second approval". Tampil di samping judul. */
  stageLabel?: string
  /** Nama menu antrean ini di User Role, sama dengan approval_menus.name di NDS. Disebut di pesan "belum punya akses". */
  menuName: string
  /** Kalimat di banner besar (tablet, PC). */
  heroDescription: string
  /** Nama dokumen, misalnya "Payment Voucher List". Bentuk jamaknya cukup ditambah "s". */
  documentName: string
  /** Singkatan dokumen, misalnya "PVL". Bentuk jamaknya cukup ditambah "s". */
  shortName: string
  /** Status dokumen yang menunggu di antrean ini, seperti tertulis di label, misalnya "Draft". */
  waitingStatusLabel: string
  /** true kalau dokumennya punya rekening pembayar (Payment List): detail menampilkan kotak "Pay from". */
  hasPayingAccount?: boolean
  /** true untuk second approval: detail menampilkan siapa yang melakukan first approval. */
  hasFirstApproval?: boolean
  /** Penjelasan di kotak konfirmasi. */
  approveConfirmationText: string
  cancelConfirmationText: string
  /** Parameter alamat untuk dokumen yang detailnya terbuka, misalnya ?pvl=PVL-PV/0926/00004. */
  openedDocumentParameter: string
}

/** Pengganti ap_dev/module/AP/approve-payment-voucher-list.php. */
export const PAYMENT_VOUCHER_LIST_QUEUE: ApprovalQueueDefinition = {
  id: 'payment-voucher-list',
  apiPath: '/approval/payment-voucher-lists',
  pagePath: '/approval/payment-voucher-list',
  title: 'Payment Voucher List',
  menuName: 'Payment Voucher List',
  heroDescription:
    'Draft PVLs waiting for your approval. Open a card to review its payment vouchers, or tick several PVLs to approve them in one go.',
  documentName: 'Payment Voucher List',
  shortName: 'PVL',
  waitingStatusLabel: 'Draft',
  approveConfirmationText: 'The status will change to APPROVED. An approved PVL can no longer be cancelled.',
  cancelConfirmationText: 'The status will change to Cancel, and its payment vouchers can be added to a new PVL.',
  openedDocumentParameter: 'pvl',
}

/** Pengganti ap_dev/module/AP/approve-payment-list-first.php. */
export const PAYMENT_LIST_FIRST_QUEUE: ApprovalQueueDefinition = {
  id: 'payment-list-first',
  apiPath: '/approval/payment-lists/first',
  pagePath: '/approval/payment-list-first',
  title: 'Payment List',
  stageLabel: 'First approval',
  menuName: 'Payment List (First Approval)',
  heroDescription:
    'Draft Payment Lists waiting for your first approval. Open one to review its payment vouchers and the account they are paid from, or tick several to approve them in one go.',
  documentName: 'Payment List',
  shortName: 'PL',
  waitingStatusLabel: 'Draft',
  hasPayingAccount: true,
  approveConfirmationText:
    'The status will change to FIRST APPROVED, and the Payment List will wait for second approval. It can still be cancelled until then.',
  cancelConfirmationText: 'The status will change to Cancel, and its payment vouchers can be added to a new Payment List.',
  openedDocumentParameter: 'pl',
}

/** Pengganti ap_dev/module/AP/approve-payment-list-second.php. */
export const PAYMENT_LIST_SECOND_QUEUE: ApprovalQueueDefinition = {
  id: 'payment-list-second',
  apiPath: '/approval/payment-lists/second',
  pagePath: '/approval/payment-list-second',
  title: 'Payment List',
  stageLabel: 'Second approval',
  menuName: 'Payment List (Second Approval)',
  heroDescription:
    'Payment Lists that passed first approval and wait for your second approval. Open one to review its payment vouchers and the account they are paid from, or tick several to approve them in one go.',
  documentName: 'Payment List',
  shortName: 'PL',
  waitingStatusLabel: 'First approved',
  hasPayingAccount: true,
  hasFirstApproval: true,
  approveConfirmationText:
    "The status will change to SECOND APPROVED, and the payment vouchers will be paid from the Payment List's account. It can no longer be cancelled.",
  cancelConfirmationText: 'The status will change to Cancel, and its payment vouchers can be added to a new Payment List.',
  openedDocumentParameter: 'pl',
}

export const APPROVAL_QUEUES: ApprovalQueueDefinition[] = [
  PAYMENT_VOUCHER_LIST_QUEUE,
  PAYMENT_LIST_FIRST_QUEUE,
  PAYMENT_LIST_SECOND_QUEUE,
]

/**
 * Approval Costing dan BOM, dan request unlock-nya (Approval Center NDS, features/marketing). Sama dengan kode menunya
 * di backend.
 */
export type MarketingApprovalId = 'costing-approval' | 'bom-approval' | 'costing-unlock' | 'bom-unlock'

/**
 * Approval Purchasing (features/purchasing): FTR, General Request, PO General, PO Non General. Sama dengan kode menunya
 * di backend.
 */
export type PurchasingApprovalId =
  | 'ftr-cbd-approval'
  | 'ftr-dp-approval'
  | 'general-request-approval'
  | 'po-general-approval-manager'
  | 'po-general-approval-director'
  | 'po-non-general-approval-manager'
  | 'po-non-general-approval-director'

/**
 * Approval Finance tambahan (features/finance): Payment Regular, Payment Voucher AP, Payment Voucher Expense, Bank dan
 * Petty Cash. Sama dengan kode menunya di backend.
 */
export type FinanceApprovalId =
  | 'payment-regular'
  | 'payment-voucher-ap-first'
  | 'payment-voucher-ap-second'
  | 'payment-voucher-expense'
  | 'incoming-bank'
  | 'outgoing-bank'
  | 'petty-cash-in'
  | 'petty-cash-out'

/** Semua approval yang punya angka "menunggu" di /approval/overview (menu samping, kartu modul). */
export type ApprovalOverviewId = ApprovalQueueId | FinanceApprovalId | MarketingApprovalId | PurchasingApprovalId

export const APPROVAL_OVERVIEW_IDS: ApprovalOverviewId[] = [
  ...APPROVAL_QUEUES.map((queue) => queue.id),
  'payment-regular',
  'payment-voucher-ap-first',
  'payment-voucher-ap-second',
  'payment-voucher-expense',
  'incoming-bank',
  'outgoing-bank',
  'petty-cash-in',
  'petty-cash-out',
  'costing-approval',
  'bom-approval',
  'costing-unlock',
  'bom-unlock',
  'ftr-cbd-approval',
  'ftr-dp-approval',
  'general-request-approval',
  'po-general-approval-manager',
  'po-general-approval-director',
  'po-non-general-approval-manager',
  'po-non-general-approval-director',
]

/** Antrean yang sedang dibuka. Dipasang oleh ApprovalQueueBoard untuk semua komponen di dalamnya. */
export const ApprovalQueueContext = createContext<ApprovalQueueDefinition | null>(null)

/** Tujuan tombol Back di halaman antrean (halaman grup modulnya, atau Modules). Dipasang oleh ApprovalQueueBoard. */
export const QueueBackPathContext = createContext('/')

/** Definisi antrean yang sedang dibuka (judul, singkatan, alamat API). Hanya di dalam ApprovalQueueBoard. */
export function useApprovalQueueDefinition(): ApprovalQueueDefinition {
  const queue = useContext(ApprovalQueueContext)
  if (!queue) throw new Error('useApprovalQueueDefinition must be used inside ApprovalQueueBoard')
  return queue
}
