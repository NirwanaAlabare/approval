import type { PurchasingApprovalId } from '@/features/approval'

// ---------------------------------------------------------------------------
// Approval FTR CBD dan FTR DP, pengganti ap_dev/module/AP/approve_ftrcbd.php dan approve_ftrdp.php.
// Yang berbeda antara keduanya (alamat API, judul, kolom nilai) ditulis di sini; aturannya di backend
// (models/purchasingApproval.go), sama persis dengan halaman PHP-nya.
// ---------------------------------------------------------------------------

export interface PurchasingApprovalDefinition {
  /** Kode menu di User Role (approval_menus.code) dan kunci angka di /approval/overview. */
  id: PurchasingApprovalId
  apiPath: string
  pagePath: string
  /** Judul halaman, misalnya "FTR CBD". */
  title: string
  /** Nama menu ini di User Role, sama dengan approval_menus.name di NDS. Disebut di pesan "belum punya akses". */
  menuName: string
  /** Nama dokumen, misalnya "FTR CBD"; jamaknya cukup ditambah "s". */
  documentName: string
  /**
   * true untuk FTR DP: nilainya total PO, DP (persen dan jumlah) dan sisa (balance), bukan subtotal dan pajak.
   * Kartu antrean juga menampilkan jumlah DP yang diminta.
   */
  isDownPayment: boolean
  /** Label total di kartu dan detail: "Total" (CBD) atau "Total PO" (DP), sama dengan halaman PHP. */
  totalLabel: string
  heroDescription: string
  /** Penjelasan di kotak konfirmasi. */
  approveConfirmationText: string
  cancelConfirmationText: string
}

export const FTR_CBD_APPROVAL: PurchasingApprovalDefinition = {
  id: 'ftr-cbd-approval',
  apiPath: '/approval/ftr-cbds',
  pagePath: '/approval/ftr-cbd',
  title: 'FTR CBD',
  menuName: 'FTR CBD Approval',
  documentName: 'FTR CBD',
  isDownPayment: false,
  totalLabel: 'Total',
  heroDescription:
    'Draft FTR CBDs waiting for your approval. Open one to review its POs, or tick several FTRs to approve them in one go.',
  approveConfirmationText: 'The status will change to Approved. An approved FTR CBD can no longer be cancelled.',
  cancelConfirmationText: 'The status will change to Cancel.',
}

export const FTR_DP_APPROVAL: PurchasingApprovalDefinition = {
  id: 'ftr-dp-approval',
  apiPath: '/approval/ftr-dps',
  pagePath: '/approval/ftr-dp',
  title: 'FTR DP',
  menuName: 'FTR DP Approval',
  documentName: 'FTR DP',
  isDownPayment: true,
  totalLabel: 'Total PO',
  heroDescription:
    'Draft FTR DPs waiting for your approval. Open one to review the down payment per PO, or tick several FTRs to approve them in one go.',
  approveConfirmationText: 'The status will change to Approved. An approved FTR DP can no longer be cancelled.',
  cancelConfirmationText: 'The status will change to Cancel.',
}

/** Parameter alamat untuk FTR yang detailnya terbuka, misalnya ?ftr=FTR/C/NAG/1026/00687. */
export const OPENED_FTR_PARAMETER = 'ftr'
