import { backendApi } from '@/lib/backendApi'

import type { PoGeneralApprovalDefinition } from '../poGeneral'
import type {
  PoGeneral,
  PoGeneralActionResponseFromBackend,
  PoGeneralActionResult,
  PoGeneralApprovalData,
  PoGeneralFromBackend,
  PoGeneralListResponseFromBackend,
  PoGeneralTab,
} from '../types'

function readPo(po: PoGeneralFromBackend, tab: PoGeneralTab): PoGeneral {
  return {
    id: po.id,
    number: po.number,
    date: po.date,
    supplier: po.supplier,
    departments: po.departments ?? [],
    expectedDate: po.expected_date,
    status: po.status,
    currency: po.currency,
    ppnRate: po.ppn_rate,
    itemsTotal: po.items_total,
    otherCostTotal: po.other_cost_total,
    ppnTotal: po.ppn_total,
    total: po.total,
    submittedBy: po.submitted_by,
    submittedByUsername: po.submitted_by_username,
    notes: po.notes,
    revision: po.revision,
    savedInSignalbit: po.saved_in_signalbit,
    manager: po.manager,
    director: po.director,
    updatedAt: po.updated_at,
    items: (po.items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      code: item.code,
      type: item.type,
      requestNumber: item.request_number,
      department: item.department,
      qty: item.qty,
      unit: item.unit,
      price: item.price,
    })),
    tab,
  }
}

/**
 * Halaman approval satu tahap: semua PO yang menunggu tahap ini, dan PO yang pernah di-approve user ini di tahap ini
 * (terbaru dulu, dibatasi). Urutannya dari backend: tanggal PO terbaru dulu, sama dengan NDS.
 */
export async function fetchPoGeneralApprovals(
  approval: PoGeneralApprovalDefinition,
  signal?: AbortSignal,
): Promise<PoGeneralApprovalData> {
  const response = await backendApi.get<PoGeneralListResponseFromBackend>(approval.apiPath, { signal })
  const data = response.data.data

  return {
    waiting: (data.waiting ?? []).map((po) => readPo(po, 'waiting')),
    history: (data.history ?? []).map((po) => readPo(po, 'history')),
    historyLimit: data.history_limit,
  }
}

function readResults(response: PoGeneralActionResponseFromBackend): PoGeneralActionResult[] {
  return response.data.map((result) => ({
    id: result.id,
    number: result.number,
    succeeded: result.success,
    message: result.message,
    status: result.status ?? null,
    savedInSignalbit: result.saved_in_signalbit,
  }))
}

/**
 * Approve beberapa PO sekaligus. Backend memproses tiap PO sendiri-sendiri (sama dengan NDS yang mengirimnya satu per
 * satu), jadi sebagian bisa berhasil dan sebagian gagal: lihat `succeeded` dan `message` di tiap hasil.
 */
export async function approvePoGenerals(
  approval: PoGeneralApprovalDefinition,
  ids: number[],
): Promise<PoGeneralActionResult[]> {
  const response = await backendApi.post<PoGeneralActionResponseFromBackend>(`${approval.apiPath}/approve`, { ids })
  return readResults(response.data)
}

/** Return satu PO ke pembuatnya. reason (opsional) hanya disimpan di riwayat approval; tidak dikirim kalau kosong. */
export async function returnPoGeneral(
  approval: PoGeneralApprovalDefinition,
  id: number,
  reason = '',
): Promise<PoGeneralActionResult[]> {
  const response = await backendApi.post<PoGeneralActionResponseFromBackend>(`${approval.apiPath}/return`, {
    id,
    ...(reason ? { reason } : {}),
  })
  return readResults(response.data)
}
