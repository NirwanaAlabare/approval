// ---------------------------------------------------------------------------
// Bentuk data yang dipakai di dalam aplikasi React (camelCase, mudah dibaca).
// ---------------------------------------------------------------------------

/** Jumlah dalam satu mata uang. */
export interface CurrencyTotal {
  currency: string
  total: number
}

/** Satu FTR (CBD atau DP) yang menunggu approval: satu baris antrean, dari baris-baris draft-nya. */
export interface FtrDocument {
  number: string
  /** Tanggal FTR, format "YYYY-MM-DD". */
  date: string | null
  supplier: string
  createdBy: string
  /** Format "YYYY-MM-DD HH:MM:SS". FTR menunggu approval sejak dibuat. */
  createdAt: string | null
  /** Nomor PO di dalam FTR ini, urut, tanpa yang dobel. */
  poNumbers: string[]
  /** Total per mata uang (FTR DP: total PO), urut kode mata uang. */
  totals: CurrencyTotal[]
  /** FTR DP: jumlah DP yang diminta per mata uang. null untuk FTR CBD. */
  downPaymentTotals: CurrencyTotal[] | null
}

/** Satu PO di dalam FTR: baris-baris PO itu dijumlahkan. */
export interface FtrLine {
  poNumber: string
  /** Format "YYYY-MM-DD". */
  poDate: string | null
  piNumber: string
  currency: string
  /** FTR CBD saja (null untuk DP). */
  subtotal: number | null
  tax: number | null
  /** FTR CBD: subtotal + pajak. FTR DP: total PO. */
  total: number
  /** FTR DP saja (null untuk CBD): persen DP seperti tersimpan, jumlah DP, dan sisa yang belum dibayar. */
  downPaymentPercent: string | null
  downPayment: number | null
  balance: number | null
}

/** Satu FTR lengkap dengan PO-nya, untuk detail. */
export interface FtrDetail {
  number: string
  date: string | null
  /** Tanggal bayar, format "YYYY-MM-DD". */
  paymentDate: string | null
  supplier: string
  status: string
  createdBy: string
  createdAt: string | null
  lines: FtrLine[]
}

export type PurchasingAction = 'approve' | 'cancel'

/** Hasil approve/cancel untuk satu FTR. */
export interface PurchasingActionResult {
  number: string
  succeeded: boolean
  message: string
}

/** Hasil satu kali menekan Approve atau Cancel (bisa banyak FTR sekaligus). */
export interface PurchasingActionOutcome {
  action: PurchasingAction
  results: PurchasingActionResult[]
}

// ---------------------------------------------------------------------------
// Bentuk data persis seperti yang dikirim backend Go (snake_case).
// Hanya dipakai di folder api/, lalu langsung diubah ke bentuk di atas.
// ---------------------------------------------------------------------------

export interface FtrDocumentFromBackend {
  number: string
  date: string | null
  supplier: string
  created_by: string
  created_date: string | null
  po_numbers: string[] | null
  totals: CurrencyTotal[] | null
  down_payment_totals: CurrencyTotal[] | null
}

export interface FtrDocumentsResponseFromBackend {
  message: string
  data: FtrDocumentFromBackend[]
}

export interface FtrDetailResponseFromBackend {
  message: string
  data: {
    number: string
    date: string | null
    payment_date: string | null
    supplier: string
    status: string
    created_by: string
    created_date: string | null
    lines: {
      po_number: string
      po_date: string | null
      pi_number: string
      currency: string
      subtotal: number | null
      tax: number | null
      total: number
      down_payment_percent: string | null
      down_payment: number | null
      balance: number | null
    }[]
  }
}

export interface PurchasingActionResponseFromBackend {
  message: string
  success_count: number
  failed_count: number
  data: { number: string; success: boolean; message: string }[]
}
