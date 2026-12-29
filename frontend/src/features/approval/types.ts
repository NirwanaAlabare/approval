import type { ApprovalOverviewId } from './approvalQueues'

// ---------------------------------------------------------------------------
// Bentuk data yang dipakai di dalam aplikasi React (camelCase, mudah dibaca).
// ---------------------------------------------------------------------------

/** Jumlah total voucher dalam satu mata uang. */
export interface CurrencyTotal {
  currency: string
  total: number
}

/**
 * Satu dokumen berisi Payment Voucher yang menunggu approval: sebuah Payment Voucher List (PVL)
 * atau sebuah Payment List (PL). Keduanya berbentuk sama, jadi memakai tipe dan komponen yang sama.
 */
export interface PaymentVoucherList {
  plNumber: string
  /** Format "YYYY-MM-DD". */
  plDate: string | null
  description: string
  /** Jumlah Payment Voucher di dalam dokumen ini (yang tidak di-cancel). */
  paymentVoucherCount: number
  createdBy: string
  /** Format "YYYY-MM-DD HH:MM:SS". */
  createdAt: string | null
  /**
   * Sejak kapan dokumen ini menunggu approval di antrean ini (format "YYYY-MM-DD HH:MM:SS"):
   * waktu dibuat, atau waktu first approval untuk second approval. Dipakai label lama menunggu.
   */
  waitingSince: string | null
  /** Second approval: siapa yang melakukan first approval. null di antrean lain. */
  firstApproval: { approvedBy: string; approvedAt: string | null } | null
  /** Payment List: rekening (bank atau kas kecil) yang membayar. null kalau tidak ada. */
  payingAccount: PayingAccount | null
  /** Total per mata uang, urut kode mata uang. */
  totals: CurrencyTotal[]
}

/** Rekening pembayar sebuah Payment List. */
export interface PayingAccount {
  accountNumber: string
  /** Nama bank (b_masterbank) atau nama akun kas kecil (mastercoa_v2); bisa kosong. */
  name: string
  currency: string
}

/** Ringkasan satu antrean untuk angka di menu samping dan halaman Modules. */
export interface ApprovalQueueOverview {
  /** false kalau pengguna tidak punya menu antrean ini di SignalBit: menu dan angkanya tidak ditampilkan. */
  hasAccess: boolean
  waitingCount: number
  paymentVoucherCount: number
  /** Sejak kapan tiap dokumen menunggu, untuk menghitung yang terlambat dan yang baru masuk hari ini. */
  waitingSinceDates: string[]
}

/** Ringkasan semua antrean approval, per ID antrean. */
export type ApprovalOverview = Partial<Record<ApprovalOverviewId, ApprovalQueueOverview>>

/** Satu Payment Voucher di dalam sebuah PVL atau Payment List. */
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

/** Hasil approve/cancel untuk satu dokumen. */
export interface ApprovalActionResult {
  plNumber: string
  succeeded: boolean
  message: string
}

/** Hasil satu kali menekan Approve atau Cancel (bisa banyak dokumen sekaligus). */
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
  waiting_since: string | null
  first_approved_by: string | null
  first_approved_date: string | null
  from_account: string | null
  from_account_name: string | null
  from_account_currency: string | null
  totals: { currency: string; total: number }[]
}

export interface PaymentVoucherListsResponseFromBackend {
  message: string
  data: PaymentVoucherListFromBackend[]
}

export interface ApprovalOverviewResponseFromBackend {
  message: string
  data: {
    queues: Record<
      string,
      {
        has_access: boolean
        summary?: {
          waiting_count: number
          payment_voucher_count: number
          waiting_since_dates: string[]
        }
      }
    >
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
