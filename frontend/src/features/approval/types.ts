// ---------------------------------------------------------------------------
// Bentuk data yang dipakai di dalam aplikasi React (camelCase, mudah dibaca).
// ---------------------------------------------------------------------------

/** Jumlah total voucher dalam satu mata uang. */
export interface CurrencyTotal {
  currency: string
  total: number
}

/** Satu Payment Voucher List (PVL) berstatus Draft yang menunggu approval. */
export interface PaymentVoucherList {
  plNumber: string
  /** Format "YYYY-MM-DD". */
  plDate: string | null
  description: string
  /** Jumlah Payment Voucher di dalam PVL ini (yang tidak di-cancel). */
  paymentVoucherCount: number
  createdBy: string
  /** Format "YYYY-MM-DD HH:MM:SS". */
  createdAt: string | null
  /** Total per mata uang, urut kode mata uang. */
  totals: CurrencyTotal[]
}

/** Ringkasan untuk badge di navbar dan kartu di Dashboard. */
export interface ApprovalOverview {
  /** false kalau pengguna tidak punya menu approval di SignalBit: badge dan kartu tidak ditampilkan. */
  hasAccess: boolean
  waitingCount: number
  paymentVoucherCount: number
  oldestPlNumber: string
  /** Format "YYYY-MM-DD HH:MM:SS". */
  oldestCreatedAt: string | null
}

/** Satu Payment Voucher di dalam sebuah PVL. */
export interface PaymentVoucherInList {
  /** Regular, Biaya, SaldoAwal, CBD, DP, atau Installment. */
  type: string
  pvNumber: string
  /** Format "YYYY-MM-DD". */
  pvDate: string | null
  supplier: string
  currency: string
  total: number
  description: string
}

export type ApprovalAction = 'approve' | 'cancel'

/** Hasil approve/cancel untuk satu PVL. */
export interface ApprovalActionResult {
  plNumber: string
  succeeded: boolean
  message: string
}

/** Hasil satu kali menekan Approve atau Cancel (bisa banyak PVL sekaligus). */
export interface ApprovalActionOutcome {
  action: ApprovalAction
  results: ApprovalActionResult[]
}

// ---------------------------------------------------------------------------
// Bentuk data persis seperti yang dikirim backend Go (snake_case).
// Hanya dipakai di folder api/, lalu langsung diubah ke bentuk di atas.
// ---------------------------------------------------------------------------

export interface PaymentVoucherListFromBackend {
  pl_number: string
  pl_date: string | null
  description: string
  pv_count: number
  created_by: string
  created_date: string | null
  totals: { currency: string; total: number }[]
}

export interface PaymentVoucherListsResponseFromBackend {
  message: string
  data: PaymentVoucherListFromBackend[]
}

export interface ApprovalOverviewResponseFromBackend {
  message: string
  data: {
    has_access: boolean
    payment_voucher_lists?: {
      waiting_count: number
      payment_voucher_count: number
      oldest_pl_number: string
      oldest_created_date: string | null
    }
  }
}

export interface PaymentVouchersInListResponseFromBackend {
  message: string
  data: {
    pl_number: string
    payment_vouchers: {
      type_pv: string
      pv_number: string
      pv_date: string | null
      supplier: string
      currency: string
      total: number
      description: string
    }[]
  }
}

export interface ApprovalActionResponseFromBackend {
  message: string
  success_count: number
  failed_count: number
  data: {
    pl_number: string
    success: boolean
    message: string
  }[]
}
