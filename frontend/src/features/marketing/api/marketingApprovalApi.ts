import { backendApi } from '@/lib/backendApi'

import { MARKETING_STATUS_TABS, type MarketingApprovalDefinition } from '../marketingApprovals'
import type {
  BomDetail,
  CostingDetail,
  MarketingAction,
  MarketingDecisionResponseFromBackend,
  MarketingDecisionResult,
  MarketingDocumentPage,
  MarketingDocumentPageResponseFromBackend,
  MarketingListQuery,
  MarketingStatus,
  MarketingTimelineEntry,
  MarketingTimelineResponseFromBackend,
} from '../types'

/** Angka per status dengan semua status terisi (status yang tidak dikirim backend = 0). */
function countsOfEveryStatus(counts: Partial<Record<MarketingStatus, number>>): Record<MarketingStatus, number> {
  return Object.fromEntries(MARKETING_STATUS_TABS.map((tab) => [tab.id, counts[tab.id] ?? 0])) as Record<
    MarketingStatus,
    number
  >
}

/**
 * Satu halaman daftar Costing / BOM (satu baris per dokumen), dan jumlah dokumen per status. Di menu unlock: dokumen
 * yang request unlock-nya menunggu (status tidak dipakai).
 */
export async function fetchMarketingDocuments(
  approval: MarketingApprovalDefinition,
  query: MarketingListQuery,
  signal?: AbortSignal,
): Promise<MarketingDocumentPage> {
  const response = await backendApi.get<MarketingDocumentPageResponseFromBackend>(approval.apiPath, {
    signal,
    params: {
      status: query.status,
      keyword: query.keyword || undefined,
      sort: query.sortOrder === 'oldest-first' ? 'oldest' : 'newest',
      per_document: true,
      page: query.page,
      per_page: query.perPage,
    },
  })
  const data = response.data.data
  return {
    documents: data.documents.map((document) => ({
      id: document.id,
      costingId: document.costing_id,
      costingNumber: document.costing_no,
      salesOrderNumbers: document.so_no,
      number: document.number,
      date: document.date,
      dueDate: document.due_date,
      worksheet: document.worksheet,
      market: document.market,
      qty: document.qty,
      buyer: document.buyer,
      brand: document.brand,
      style: document.style,
      confirmPrice: document.confirm_price,
      currency: document.currency,
      productGroup: document.product_group,
      productItems: document.product_items,
      status: document.status,
      unlockPending: document.unlock_pending,
      unlockReason: document.unlock_reason,
      unlockRequestedBy: document.unlock_requested_by,
      unlockRequestedAt: document.unlock_requested_at,
      waitingSince: document.waiting_since,
      note: document.note,
    })),
    totalRows: data.total_rows,
    statusCounts: countsOfEveryStatus(data.status_counts),
    statusTotals: countsOfEveryStatus(data.status_totals),
    oldestAwaiting: data.oldest_awaiting && {
      number: data.oldest_awaiting.number,
      waitingSince: data.oldest_awaiting.waiting_since,
    },
    requestTotal: data.request_total,
    oldestRequest: data.oldest_request && {
      number: data.oldest_request.number,
      waitingSince: data.oldest_request.waiting_since,
    },
    seenAt: data.seen_at,
  }
}

/** Approve / Return to Staff / Cancel, atau Unlock di menu unlock; hasilnya per dokumen. */
export async function decideMarketingDocuments(
  approval: MarketingApprovalDefinition,
  input: { ids: number[]; action: MarketingAction; note: string; seenAt: string },
): Promise<MarketingDecisionResult[]> {
  const response =
    input.action === 'unlock'
      ? await backendApi.post<MarketingDecisionResponseFromBackend>(`${approval.apiPath}/unlock`, { ids: input.ids })
      : await backendApi.post<MarketingDecisionResponseFromBackend>(`${approval.apiPath}/decide`, {
          ids: input.ids,
          action: input.action,
          note: input.note,
          seen_at: input.seenAt,
        })
  return response.data.data.map((result) => ({
    id: result.id,
    number: result.number,
    succeeded: result.success,
    message: result.message,
  }))
}

/** Timeline Costing (untuk BOM: timeline Costing-nya), terlama dulu. */
export async function fetchMarketingTimeline(
  approval: MarketingApprovalDefinition,
  documentId: number,
  signal?: AbortSignal,
): Promise<MarketingTimelineEntry[]> {
  const response = await backendApi.get<MarketingTimelineResponseFromBackend>(
    `${approval.apiPath}/${documentId}/timeline`,
    { signal },
  )
  return response.data.data.timeline.map(({ by_system: bySystem, ...entry }) => ({ ...entry, bySystem }))
}

/** "price_px_idr" menjadi "pricePxIdr". */
function camelCaseOf(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())
}

/** Nama kolom detail dari backend (snake_case) menjadi camelCase, sampai ke dalam. */
function withCamelCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withCamelCaseKeys)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [camelCaseOf(key), withCamelCaseKeys(inner)]))
}

/** Detail Costing seperti halaman detail Costing NDS (angka dihitung backend dengan rumus NDS). */
export async function fetchCostingDetail(
  approval: MarketingApprovalDefinition,
  documentId: number,
  signal?: AbortSignal,
): Promise<CostingDetail> {
  const response = await backendApi.get<{ data: unknown }>(`${approval.apiPath}/${documentId}/detail`, { signal })
  return withCamelCaseKeys(response.data.data) as CostingDetail
}

/** Detail BOM seperti halaman detail BOM NDS. */
export async function fetchBomDetail(
  approval: MarketingApprovalDefinition,
  documentId: number,
  signal?: AbortSignal,
): Promise<BomDetail> {
  const response = await backendApi.get<{ data: unknown }>(`${approval.apiPath}/${documentId}/detail`, { signal })
  return withCamelCaseKeys(response.data.data) as BomDetail
}

/** Gambar Costing ke-index (mulai 0). Gambar butuh token login, jadi diambil lewat API, tidak langsung di src. */
export async function fetchMarketingImage(
  approval: MarketingApprovalDefinition,
  documentId: number,
  index: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await backendApi.get<Blob>(`${approval.apiPath}/${documentId}/images/${index}`, {
    signal,
    responseType: 'blob',
  })
  return response.data
}
