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

// ---------------------------------------------------------------------------
// General Request (NDS Purchasing): request barang yang memilih user ini sebagai approver.
// ---------------------------------------------------------------------------

/** Tab halaman approval, sama dengan tab NDS: Menunggu Saya, Disetujui, Ditolak, Dibatalkan. */
export type GeneralRequestTab = 'waiting' | 'approved' | 'rejected' | 'cancelled'

/** Approve bisa banyak sekaligus; reject satu per satu (sama dengan NDS). */
export type GeneralRequestAction = 'approve' | 'reject'

/** Approver 1 atau 2 yang dipilih pemohon. */
export interface GeneralRequestApprover {
  slot: number
  username: string
  name: string
  /** Waktu approve, "YYYY-MM-DD HH:MM:SS"; null selama belum approve (NDS tidak mencatat siapa yang menolak). */
  approvedAt: string | null
  isMe: boolean
}

/** Satu baris barang, apa adanya dari NDS (barang yang sama digabung di layar, lihat mergeRequestItems). */
export interface GeneralRequestItem {
  id: number
  /** Id barang di Master Item General; null kalau barangnya sudah tidak ada. */
  itemId: number | null
  code: string | null
  name: string
  notes: string | null
  subDepartment: string | null
  qty: number
  unitId: number | null
  unit: string
  currencyId: number | null
  currency: string | null
  /** null = harga belum diisi pemohon. */
  price: number | null
  /** Tanggal dibutuhkan, "YYYY-MM-DD". */
  neededDate: string | null
}

/** Satu General Request di halaman approval. */
export interface GeneralRequest {
  id: number
  number: string
  /** Tanggal request, "YYYY-MM-DD". */
  date: string | null
  department: string
  requester: string
  requesterUsername: string | null
  /** Status seperti di NDS (bahasa Indonesia): Menunggu Approval, Proses PO, Sudah PO, ... Tampil lewat getStatusLabel. */
  status: string
  notes: string | null
  createdAt: string | null
  /** Perubahan terakhir; untuk yang menunggu: sejak kapan menunggu (diisi NDS saat request diajukan). */
  updatedAt: string | null
  /** Tanggal dibutuhkan paling awal dari barang-barangnya. */
  neededDate: string | null
  tab: GeneralRequestTab
  /** true kalau user ini masih bisa approve / reject (menunggu dan belum ia approve). */
  canDecide: boolean
  approvers: GeneralRequestApprover[]
  items: GeneralRequestItem[]
}

/** Barang yang sama (satuan, tanggal butuh, mata uang dan harga sama) dari beberapa sub dept, digabung jadi satu. */
export interface MergedRequestItem extends GeneralRequestItem {
  /** Rincian per sub dept: nama sub dept dan qty-nya. */
  parts: { subDepartment: string; qty: number }[]
}

export interface GeneralRequestList {
  requests: GeneralRequest[]
  /** Rentang tanggal request untuk tab selain Waiting, "YYYY-MM-DD". */
  from: string
  to: string
}

/** Hasil approve / reject untuk satu request. */
export interface GeneralRequestActionResult {
  id: number
  number: string
  succeeded: boolean
  message: string
}

/** Hasil satu kali menekan Approve atau Reject. */
export interface GeneralRequestActionOutcome {
  action: GeneralRequestAction
  results: GeneralRequestActionResult[]
}

export interface GeneralRequestListResponseFromBackend {
  message: string
  data: {
    from: string
    to: string
    requests: {
      id: number
      number: string
      date: string | null
      department: string
      requester: string
      requester_username: string | null
      status: string
      notes: string | null
      created_at: string | null
      updated_at: string | null
      needed_date: string | null
      tab: GeneralRequestTab
      can_decide: boolean
      approvers: { slot: number; username: string; name: string; approved_at: string | null; is_me: boolean }[]
      items: {
        id: number
        item_id: number | null
        code: string | null
        name: string
        notes: string | null
        sub_department: string | null
        qty: number
        unit_id: number | null
        unit: string
        currency_id: number | null
        currency: string | null
        price: number | null
        needed_date: string | null
      }[]
    }[]
  }
}

export interface GeneralRequestActionResponseFromBackend {
  message: string
  success_count: number
  failed_count: number
  data: { id: number; number: string; success: boolean; message: string }[]
}

// ---------------------------------------------------------------------------
// PO General (NDS Purchase Order): approval tahap Manager dan Director.
// ---------------------------------------------------------------------------

/** Tab halaman approval, sama dengan NDS: Awaiting {tahap} dan My Approval History. */
export type PoGeneralTab = 'waiting' | 'history'

/** Approve bisa banyak sekaligus; Return satu per satu (sama dengan NDS). */
export type PoGeneralAction = 'approve' | 'return'

/** Siapa yang approve di satu tahap dan kapan ("YYYY-MM-DD HH:MM:SS", WIB). */
export interface PoGeneralStageApproval {
  name: string
  at: string | null
}

/** Satu baris PO. */
export interface PoGeneralItem {
  id: number
  name: string
  code: string | null
  /** Subgroup barang (kolom Type di NDS). */
  type: string | null
  requestNumber: string | null
  department: string | null
  qty: number
  unit: string | null
  price: number
}

/** Satu PO General di halaman approval. */
export interface PoGeneral {
  id: number
  number: string
  /** Tanggal PO, "YYYY-MM-DD". */
  date: string | null
  supplier: string
  /** Departemen General Request baris-barisnya. */
  departments: string[]
  expectedDate: string | null
  /** Status persis NDS: Awaiting Manager, Awaiting Director, Approved, Returned, Cancel, Draft. */
  status: string
  currency: string
  /** Tarif PPN barang dalam persen (0 = tanpa PPN). */
  ppnRate: number
  itemsTotal: number
  /** Other Cost (Discount dan sejenisnya mengurangi). */
  otherCostTotal: number
  ppnTotal: number
  /** Barang + Other Cost + PPN, sama dengan kolom Total NDS. */
  total: number
  submittedBy: string
  submittedByUsername: string | null
  notes: string | null
  /** Berapa kali diajukan ulang setelah Returned (Rev di NDS). */
  revision: number
  savedInSignalbit: boolean
  manager: PoGeneralStageApproval | null
  director: PoGeneralStageApproval | null
  /** Perubahan terakhir; untuk yang menunggu: sejak kapan menunggu di tahap ini. */
  updatedAt: string | null
  items: PoGeneralItem[]
  tab: PoGeneralTab
}

export interface PoGeneralApprovalData {
  waiting: PoGeneral[]
  history: PoGeneral[]
  /** Riwayat dibatasi PO terbaru sebanyak ini (NDS: 100). */
  historyLimit: number
}

/** Hasil approve / return untuk satu PO. */
export interface PoGeneralActionResult {
  id: number
  number: string
  succeeded: boolean
  message: string
  /** Status baru PO kalau berhasil. */
  status: string | null
  /** true kalau approve Director juga menyimpan PO ke Signalbit. */
  savedInSignalbit: boolean
}

/** Hasil satu kali menekan Approve atau Return. */
export interface PoGeneralActionOutcome {
  action: PoGeneralAction
  results: PoGeneralActionResult[]
}

export interface PoGeneralFromBackend {
  id: number
  number: string
  date: string | null
  supplier: string
  departments: string[] | null
  expected_date: string | null
  status: string
  currency: string
  ppn_rate: number
  items_total: number
  other_cost_total: number
  ppn_total: number
  total: number
  submitted_by: string
  submitted_by_username: string | null
  notes: string | null
  revision: number
  saved_in_signalbit: boolean
  manager: PoGeneralStageApproval | null
  director: PoGeneralStageApproval | null
  updated_at: string | null
  items:
    | {
        id: number
        name: string
        code: string | null
        type: string | null
        request_number: string | null
        department: string | null
        qty: number
        unit: string | null
        price: number
      }[]
    | null
}

export interface PoGeneralListResponseFromBackend {
  message: string
  data: { waiting: PoGeneralFromBackend[] | null; history: PoGeneralFromBackend[] | null; history_limit: number }
}

export interface PoGeneralActionResponseFromBackend {
  message: string
  success_count: number
  failed_count: number
  data: {
    id: number
    number: string
    success: boolean
    message: string
    status?: string
    saved_in_signalbit: boolean
  }[]
}

// ---------------------------------------------------------------------------
// PO Non General (NDS Purchasing PO, barang produksi per worksheet): approval tahap Manager dan Director.
// ---------------------------------------------------------------------------

/**
 * Tab halaman approval, sama dengan NDS: Awaiting {tahap}, Cancelled, Approved, dan Unlock Request (hanya Manager,
 * PO Approved yang staf-nya minta dibuka lagi).
 */
export type PoNonGeneralTab = 'waiting' | 'cancelled' | 'approved' | 'unlock'

/** Tombol yang tampil di NDS: Approve dan Cancel (PO yang menunggu tahap ini), Unlock (Manager, Unlock Request). */
export type PoNonGeneralAction = 'approve' | 'cancel' | 'unlock'

/** Status persis NDS (dihitung dari po_header). */
export type PoNonGeneralStatus = 'awaiting_manager' | 'awaiting_director' | 'approved' | 'cancel' | 'return'

/** Satu baris barang PO (yang sama per worksheet, barang dan satuan konversi berurutan, sama dengan NDS). */
export interface PoNonGeneralItem {
  id: number
  worksheet: string | null
  style: string | null
  buyer: string | null
  name: string | null
  qty: number
  unit: string | null
  price: number
  priceCosting: number | null
}

/** Satu Other Cost. amount bertanda: kategori pengurang (Discount, LOSS, ...) negatif. */
export interface PoNonGeneralCost {
  category: string | null
  amount: number
  isPpn: boolean
  description: string | null
}

/** Satu baris timeline PO (process_logs NDS). */
export interface PoNonGeneralEvent {
  action: string
  revision: number
  from: string | null
  to: string | null
  note: string | null
  user: string | null
  /** "YYYY-MM-DD HH:MM:SS" (WIB). */
  at: string | null
}

export interface PoNonGeneralUnlockRequest {
  reason: string
  requestedBy: string | null
  requestedAt: string | null
}

/** Satu PO Non General di halaman approval. */
export interface PoNonGeneral {
  id: number
  number: string
  /** Tanggal PO, "YYYY-MM-DD". */
  date: string | null
  /** Due Date di NDS (expected date), "YYYY-MM-DD". */
  expectedDate: string | null
  type: string | null
  commercialType: string | null
  supplier: string | null
  /** Style worksheet-worksheet di PO, dipisah koma (kolom Style NDS). */
  styles: string | null
  paymentTerm: string | null
  paymentDays: string | null
  paymentDayType: string | null
  currency: string
  /** Tarif PPN dalam persen (0 = tanpa PPN). */
  ppnRate: number
  notes: string | null
  status: PoNonGeneralStatus
  /** Revisi PO (naik setiap kali di-unlock). */
  revision: number
  submittedBy: string
  submittedByUsername: string | null
  createdAt: string | null
  /** Sejak kapan menunggu tahap ini (atau sejak Request Unlock diajukan). */
  waitingSince: string | null
  savedInSignalbit: boolean
  manager: PoGeneralStageApproval | null
  director: PoGeneralStageApproval | null
  unlockRequest: PoNonGeneralUnlockRequest | null
  itemsTotal: number
  /** Other Cost yang menambah (termasuk PPN-nya kalau dicentang PPN). */
  otherCostTotal: number
  /** Other Cost pengurang (Discount dan sejenisnya), angka positif. */
  discountTotal: number
  ppnTotal: number
  /** Barang + Other Cost - Discount + PPN, sama dengan total NDS. */
  total: number
  items: PoNonGeneralItem[]
  costs: PoNonGeneralCost[]
  history: PoNonGeneralEvent[]
  tab: PoNonGeneralTab
}

export interface PoNonGeneralApprovalData {
  waiting: PoNonGeneral[]
  unlock: PoNonGeneral[]
  approved: PoNonGeneral[]
  cancelled: PoNonGeneral[]
  /** Jumlah semua PO Approved / Cancelled; yang dimuat hanya yang terbaru sebanyak listLimit. */
  approvedTotal: number
  cancelledTotal: number
  listLimit: number
  /** Tab Unlock Request ada (Manager, dan fitur Request Unlock sudah ada di NDS). */
  canUnlock: boolean
}

/** Hasil approve / cancel / unlock untuk satu PO. */
export interface PoNonGeneralActionResult {
  id: number
  number: string
  succeeded: boolean
  message: string
  status: string | null
  /** true kalau Signalbit ikut berubah (dikirim, di-cancel, atau kembali Waiting). */
  signalbitChanged: boolean
}

export interface PoNonGeneralActionOutcome {
  action: PoNonGeneralAction
  results: PoNonGeneralActionResult[]
}

export interface PoNonGeneralFromBackend {
  id: number
  number: string
  date: string | null
  expected_date: string | null
  type: string | null
  commercial_type: string | null
  supplier: string | null
  styles: string | null
  payment_term: string | null
  payment_days: string | null
  payment_day_type: string | null
  currency: string
  ppn_rate: number
  notes: string | null
  status: PoNonGeneralStatus
  revision: number
  submitted_by: string
  submitted_by_username: string | null
  created_at: string | null
  waiting_since: string | null
  saved_in_signalbit: boolean
  manager: PoGeneralStageApproval | null
  director: PoGeneralStageApproval | null
  unlock_request: { reason: string; requested_by: string | null; requested_at: string | null } | null
  items_total: number
  other_cost_total: number
  discount_total: number
  ppn_total: number
  total: number
  items:
    | {
        id: number
        worksheet: string | null
        style: string | null
        buyer: string | null
        name: string | null
        qty: number
        unit: string | null
        price: number
        price_costing: number | null
      }[]
    | null
  costs: { category: string | null; amount: number; is_ppn: boolean; description: string | null }[] | null
  history: PoNonGeneralEvent[] | null
}

export interface PoNonGeneralListResponseFromBackend {
  message: string
  data: {
    waiting: PoNonGeneralFromBackend[] | null
    unlock_requests: PoNonGeneralFromBackend[] | null
    approved: PoNonGeneralFromBackend[] | null
    approved_total: number
    cancelled: PoNonGeneralFromBackend[] | null
    cancelled_total: number
    list_limit: number
    can_unlock: boolean
  }
}

export interface PoNonGeneralActionResponseFromBackend {
  message: string
  success_count: number
  failed_count: number
  data: {
    id: number
    number: string
    success: boolean
    message: string
    status?: string
    signalbit_changed: boolean
  }[]
}
