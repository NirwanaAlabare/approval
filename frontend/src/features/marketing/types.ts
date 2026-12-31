// Bentuk data approval Costing / BOM (Approval Center NDS), di aplikasi dan dari backend.

/** Status di Approval Center NDS. */
export type MarketingStatus = 'awaiting' | 'return' | 'cancel' | 'approved' | 'unlocked'

/** Aksi Approval Center: Approve, Return to Staff, Cancel; dan Unlock di menu unlock. */
export type MarketingAction = 'approve' | 'return' | 'cancel' | 'unlock'

/** Urutan daftar: terbaru dulu (seperti NDS) atau terlama dulu. */
export type MarketingSortOrder = 'newest-first' | 'oldest-first'

/** Satu Costing atau BOM di daftar (Sales Order sebuah Costing digabung dalam satu baris). */
export interface MarketingDocument {
  id: number
  costingId: number
  costingNumber: string | null
  /** Nomor Sales Order, dipisah koma kalau lebih dari satu. */
  salesOrderNumbers: string | null
  number: string
  date: string | null
  dueDate: string | null
  worksheet: string | null
  market: string | null
  qty: number | null
  buyer: string | null
  brand: string | null
  style: string | null
  confirmPrice: number | null
  currency: string | null
  productGroup: string | null
  productItems: string | null
  status: MarketingStatus
  unlockPending: boolean
  /** Request unlock yang menunggu: alasannya, siapa yang meminta (username NDS) dan kapan. */
  unlockReason: string | null
  unlockRequestedBy: string | null
  unlockRequestedAt: string | null
  /** Terakhir disimpan; untuk dokumen Awaiting Approval: sejak kapan menunggu. */
  waitingSince: string | null
  /** Catatan Return to Staff / Cancel terakhir. */
  note: string | null
}

export interface MarketingListQuery {
  status: MarketingStatus
  keyword: string
  sortOrder: MarketingSortOrder
  page: number
  perPage: number
}

export interface MarketingDocumentPage {
  documents: MarketingDocument[]
  /** Jumlah dokumen status ini yang cocok dengan pencarian. */
  totalRows: number
  /** Jumlah dokumen per status yang cocok dengan pencarian (angka di tab). */
  statusCounts: Record<MarketingStatus, number>
  /** Jumlah dokumen per status tanpa pencarian (angka di banner). */
  statusTotals: Record<MarketingStatus, number>
  /** Dokumen yang paling lama menunggu approval. */
  oldestAwaiting: { number: string; waitingSince: string } | null
  /** Menu unlock: jumlah dokumen dengan request unlock (tanpa pencarian) dan request yang paling lama. */
  requestTotal: number
  oldestRequest: { number: string; waitingSince: string } | null
  /** Waktu daftar dibaca; dikirim lagi saat Approve supaya dokumen yang baru diubah tidak ikut. */
  seenAt: string
}

export interface MarketingDecisionResult {
  id: number
  number: string
  succeeded: boolean
  message: string
}

export interface MarketingDecisionOutcome {
  action: MarketingAction
  results: MarketingDecisionResult[]
}

export interface MarketingTimelineEntry {
  id: number
  type: string | null
  action: string | null
  description: string | null
  /** Username; kosong kalau penggunanya tidak ditemukan (NDS juga tidak menampilkan nama). */
  user: string | null
  /** true = ditulis NDS sendiri (misalnya "ready"), bukan oleh pengguna. */
  bySystem: boolean
  at: string | null
}

// ---------------------------------------------------------------------------
// Detail (sama dengan halaman detail Costing / BOM di NDS; dihitung backend dengan rumus NDS).
// ---------------------------------------------------------------------------

export interface MarketingLockState {
  state: string | null
  requestedAt: string | null
  unlockedAt: string | null
}

export interface CostingMaterialRow {
  no: number
  content: string | null
  set: string | null
  description: string | null
  supplier: string | null
  currency: string | null
  price: number | null
  priceIdr: number | null
  priceUsd: number | null
  cons: number | null
  unit: string | null
  allowance: number | null
  valueIdr: number | null
  valueUsd: number | null
  percent: number | null
  qtyBom: number | null
  value: number | null
}

export interface CostingCategory {
  name: string
  rows: CostingMaterialRow[]
  total: { valueIdr: number; valueUsd: number; qtyBom: number; value: number }
}

export interface CostingOtherCostRow {
  no: number
  content: string | null
  set: string | null
  /** Di NDS tampil di kolom "Cons" (keterangan biaya). */
  description: string | null
  unit: string | null
  allowance: number | null
  valueIdr: number | null
  valueUsd: number | null
  percent: number | null
}

export interface CostingDetail {
  costing: {
    id: number
    number: string
    status: MarketingStatus
    statusText: string
    costingDate: string | null
    buyerName: string | null
    buyerCode: string | null
    brand: string | null
    style: string | null
    season: string | null
    productType: string | null
    unit: string | null
    productItems: { name: string; set: string | null }[]
    productItemName: string | null
    marketingOrder: string | null
    notes: string | null
    currency: string | null
    rateToIdr: number | null
    rateFromIdr: number | null
    cmPriceUsd: number | null
    qtyPlanned: number | null
    smv: number | null
    vatPercent: number | null
    gaPercent: number | null
    salesOrder: { id: number; soNo: string } | null
    lock: MarketingLockState
  }
  imageCount: number
  categories: CostingCategory[]
  otherCost: {
    rows: CostingOtherCostRow[]
    total: { valueIdr: number; valueUsd: number; percent: number }
    ga: { valueIdr: number; valueUsd: number; percent: number }
  }
  summary: {
    totalCostIdr: number
    totalCostUsd: number
    balanceOtherIdr: number
    balanceOtherUsd: number
    vatPercent: number
    vatIdr: number
    vatUsd: number
    profitIdr: number
    profitUsd: number
    profitPercent: number
    confirmPrice: number
    confirmCurrency: string | null
  }
}

export interface BomRow {
  no: number | null
  content: string | null
  /** Rowspan: 0 = sel digabung dengan baris di atasnya, 1 atau lebih = tampil dengan rowspan itu. */
  contentSpan: number
  shell: string | null
  parts: string | null
  rule: string | null
  ruleSpan: number
  color: string | null
  colorSpan: number
  size: string | null
  item: string | null
  itemSpan: number
  destination: string | null
  orig: number | null
  cons: number | null
  unit: string | null
  req: number | null
  loss: number | null
  lossValue: number | null
  total: number | null
  supplier: string | null
  price: number | null
  priceCosting: number | null
  currency: string | null
  value: number | null
}

export interface BomSection {
  label: string
  /** true = biaya (Manufacturing / Other Cost), kolomnya lebih sedikit. */
  charge: boolean
  value: number
  rows: BomRow[]
}

export interface BomDetail {
  header: {
    bomNo: string
    costingNo: string | null
    noWs: string | null
    soNo: string | null
    buyer: string | null
    buyerCode: string | null
    brand: string | null
    season: string | null
    style: string | null
    plannedQty: number | null
    unit: string | null
    productGroup: string | null
    productItem: string | null
    productSet: string | null
  }
  status: MarketingStatus
  lock: MarketingLockState
  /** Perubahan sesudah BOM dibuat (NDS: "data berubah"), misalnya qty SO. */
  staleChanges: string[]
  imageCount: number
  breakdown: {
    sizes: string[]
    rows: {
      no: number
      po: string | null
      destination: string | null
      shipMode: string | null
      color: string | null
      qty: number[]
      total: number
    }[]
    totals: number[]
    grandTotal: number
  }
  sections: BomSection[]
  totalValue: number
}

// ---------------------------------------------------------------------------
// Dari backend
// ---------------------------------------------------------------------------

export interface MarketingDocumentFromBackend {
  id: number
  costing_id: number
  costing_no: string | null
  so_no: string | null
  number: string
  date: string | null
  due_date: string | null
  worksheet: string | null
  market: string | null
  qty: number | null
  buyer: string | null
  brand: string | null
  style: string | null
  confirm_price: number | null
  currency: string | null
  product_group: string | null
  product_items: string | null
  status: MarketingStatus
  unlock_pending: boolean
  unlock_reason: string | null
  unlock_requested_by: string | null
  unlock_requested_at: string | null
  waiting_since: string | null
  note: string | null
}

export interface MarketingDocumentPageResponseFromBackend {
  message: string
  data: {
    documents: MarketingDocumentFromBackend[]
    total_rows: number
    /** Kosong ({}) di menu unlock. */
    status_counts: Partial<Record<MarketingStatus, number>>
    status_totals: Partial<Record<MarketingStatus, number>>
    oldest_awaiting: { number: string; waiting_since: string } | null
    request_total: number
    oldest_request: { number: string; waiting_since: string } | null
    seen_at: string
  }
}

export interface MarketingDecisionResponseFromBackend {
  message: string
  success_count: number
  failed_count: number
  data: { id: number; number: string; success: boolean; message: string }[]
}

export interface MarketingTimelineResponseFromBackend {
  message: string
  data: {
    costing_no: string
    timeline: (Omit<MarketingTimelineEntry, 'bySystem'> & { by_system: boolean })[]
  }
}
