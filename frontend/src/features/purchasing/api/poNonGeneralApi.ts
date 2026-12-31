import { backendApi } from '@/lib/backendApi'

import type { PoNonGeneralApprovalDefinition } from '../poNonGeneral'
import type {
  PoNonGeneral,
  PoNonGeneralAction,
  PoNonGeneralActionResponseFromBackend,
  PoNonGeneralActionResult,
  PoNonGeneralApprovalData,
  PoNonGeneralFromBackend,
  PoNonGeneralListResponseFromBackend,
  PoNonGeneralTab,
} from '../types'

function readPo(po: PoNonGeneralFromBackend, tab: PoNonGeneralTab): PoNonGeneral {
  return {
    id: po.id,
    number: po.number,
    date: po.date,
    expectedDate: po.expected_date,
    type: po.type,
    commercialType: po.commercial_type,
    supplier: po.supplier,
    styles: po.styles,
    paymentTerm: po.payment_term,
    paymentDays: po.payment_days,
    paymentDayType: po.payment_day_type,
    currency: po.currency,
    ppnRate: po.ppn_rate,
    notes: po.notes,
    status: po.status,
    revision: po.revision,
    submittedBy: po.submitted_by,
    submittedByUsername: po.submitted_by_username,
    createdAt: po.created_at,
    waitingSince: po.waiting_since,
    savedInSignalbit: po.saved_in_signalbit,
    manager: po.manager,
    director: po.director,
    unlockRequest: po.unlock_request
      ? {
          reason: po.unlock_request.reason,
          requestedBy: po.unlock_request.requested_by,
          requestedAt: po.unlock_request.requested_at,
        }
      : null,
    itemsTotal: po.items_total,
    otherCostTotal: po.other_cost_total,
    discountTotal: po.discount_total,
    ppnTotal: po.ppn_total,
    total: po.total,
    items: (po.items ?? []).map((item) => ({
      id: item.id,
      worksheet: item.worksheet,
      style: item.style,
      buyer: item.buyer,
      name: item.name,
      qty: item.qty,
      unit: item.unit,
      price: item.price,
      priceCosting: item.price_costing,
    })),
    costs: (po.costs ?? []).map((cost) => ({
      category: cost.category,
      amount: cost.amount,
      isPpn: cost.is_ppn,
      description: cost.description,
    })),
    history: po.history ?? [],
    tab,
  }
}

/**
 * Halaman approval satu tahap: PO yang menunggu tahap ini, Request Unlock (Manager), dan PO Approved / Cancelled
 * terbaru. Urutannya dari backend: PO terbaru dulu, sama dengan NDS.
 */
export async function fetchPoNonGeneralApprovals(
  approval: PoNonGeneralApprovalDefinition,
  signal?: AbortSignal,
): Promise<PoNonGeneralApprovalData> {
  const response = await backendApi.get<PoNonGeneralListResponseFromBackend>(approval.apiPath, { signal })
  const data = response.data.data

  return {
    waiting: (data.waiting ?? []).map((po) => readPo(po, 'waiting')),
    unlock: (data.unlock_requests ?? []).map((po) => readPo(po, 'unlock')),
    approved: (data.approved ?? []).map((po) => readPo(po, 'approved')),
    cancelled: (data.cancelled ?? []).map((po) => readPo(po, 'cancelled')),
    approvedTotal: data.approved_total,
    cancelledTotal: data.cancelled_total,
    listLimit: data.list_limit,
    canUnlock: data.can_unlock,
  }
}

/**
 * Approve, Cancel atau Unlock beberapa PO sekaligus. Backend memproses tiap PO sendiri-sendiri (sama dengan NDS), jadi
 * sebagian bisa berhasil dan sebagian gagal: lihat `succeeded` dan `message` di tiap hasil. reason (Cancel, opsional)
 * hanya disimpan di riwayat approval; tidak dikirim kalau kosong.
 */
export async function decidePoNonGenerals(
  approval: PoNonGeneralApprovalDefinition,
  action: PoNonGeneralAction,
  ids: number[],
  reason = '',
): Promise<PoNonGeneralActionResult[]> {
  const response = await backendApi.post<PoNonGeneralActionResponseFromBackend>(`${approval.apiPath}/${action}`, {
    ids,
    ...(action === 'cancel' && reason ? { reason } : {}),
  })
  return response.data.data.map((result) => ({
    id: result.id,
    number: result.number,
    succeeded: result.success,
    message: result.message,
    status: result.status ?? null,
    signalbitChanged: result.signalbit_changed,
  }))
}
