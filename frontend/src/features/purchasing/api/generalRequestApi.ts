import { backendApi } from '@/lib/backendApi'

import { GENERAL_REQUEST_APPROVAL } from '../generalRequests'
import type {
  GeneralRequestActionResponseFromBackend,
  GeneralRequestActionResult,
  GeneralRequestList,
  GeneralRequestListResponseFromBackend,
} from '../types'

/**
 * Semua General Request yang approver-nya user ini: yang menunggu approval, dan yang lain (bukan Draft) dengan
 * tanggal request dalam 30 hari terakhir. Urutannya dari backend: yang menunggu dulu (tanggal butuh paling dekat).
 */
export async function fetchGeneralRequests(signal?: AbortSignal): Promise<GeneralRequestList> {
  const response = await backendApi.get<GeneralRequestListResponseFromBackend>(GENERAL_REQUEST_APPROVAL.apiPath, {
    signal,
  })
  const data = response.data.data

  return {
    from: data.from,
    to: data.to,
    requests: data.requests.map((request) => ({
      id: request.id,
      number: request.number,
      date: request.date,
      department: request.department,
      requester: request.requester,
      requesterUsername: request.requester_username,
      status: request.status,
      notes: request.notes,
      createdAt: request.created_at,
      updatedAt: request.updated_at,
      neededDate: request.needed_date,
      tab: request.tab,
      canDecide: request.can_decide,
      approvers: (request.approvers ?? []).map((approver) => ({
        slot: approver.slot,
        username: approver.username,
        name: approver.name,
        approvedAt: approver.approved_at,
        isMe: approver.is_me,
      })),
      items: (request.items ?? []).map((item) => ({
        id: item.id,
        itemId: item.item_id,
        code: item.code,
        name: item.name,
        notes: item.notes,
        subDepartment: item.sub_department,
        qty: item.qty,
        unitId: item.unit_id,
        unit: item.unit,
        currencyId: item.currency_id,
        currency: item.currency,
        price: item.price,
        neededDate: item.needed_date,
      })),
    })),
  }
}

function readResults(response: GeneralRequestActionResponseFromBackend): GeneralRequestActionResult[] {
  return response.data.map((result) => ({
    id: result.id,
    number: result.number,
    succeeded: result.success,
    message: result.message,
  }))
}

/**
 * Approve beberapa request sekaligus. Backend memproses tiap request sendiri-sendiri, jadi sebagian bisa berhasil dan
 * sebagian gagal: lihat `succeeded` dan `message` di tiap hasil.
 */
export async function approveGeneralRequests(ids: number[]): Promise<GeneralRequestActionResult[]> {
  const response = await backendApi.post<GeneralRequestActionResponseFromBackend>(
    `${GENERAL_REQUEST_APPROVAL.apiPath}/approve`,
    { ids },
  )
  return readResults(response.data)
}

/** Reject satu request. reason (opsional) hanya disimpan di riwayat approval; tidak dikirim kalau kosong. */
export async function rejectGeneralRequest(id: number, reason = ''): Promise<GeneralRequestActionResult[]> {
  const response = await backendApi.post<GeneralRequestActionResponseFromBackend>(
    `${GENERAL_REQUEST_APPROVAL.apiPath}/reject`,
    { id, ...(reason ? { reason } : {}) },
  )
  return readResults(response.data)
}
