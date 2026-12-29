import { backendApi } from '@/lib/backendApi'

import type { PurchasingApprovalDefinition } from '../purchasingApprovals'
import type {
  FtrDetail,
  FtrDetailResponseFromBackend,
  FtrDocument,
  FtrDocumentsResponseFromBackend,
  PurchasingAction,
  PurchasingActionResponseFromBackend,
  PurchasingActionResult,
} from '../types'

/** Semua FTR yang menunggu approval, yang paling lama dibuat ada di atas. */
export async function fetchFtrsWaitingForApproval(approval: PurchasingApprovalDefinition): Promise<FtrDocument[]> {
  const response = await backendApi.get<FtrDocumentsResponseFromBackend>(approval.apiPath)

  return response.data.data.map((ftrFromBackend) => ({
    number: ftrFromBackend.number,
    date: ftrFromBackend.date,
    supplier: ftrFromBackend.supplier,
    createdBy: ftrFromBackend.created_by,
    createdAt: ftrFromBackend.created_date,
    poNumbers: ftrFromBackend.po_numbers ?? [],
    totals: ftrFromBackend.totals ?? [],
    downPaymentTotals: approval.isDownPayment ? (ftrFromBackend.down_payment_totals ?? []) : null,
  }))
}

/** Satu FTR dengan PO-nya. Nomornya mengandung "/", jadi dikirim sebagai query. */
export async function fetchFtrDetail(
  approval: PurchasingApprovalDefinition,
  number: string,
  signal?: AbortSignal,
): Promise<FtrDetail> {
  const response = await backendApi.get<FtrDetailResponseFromBackend>(`${approval.apiPath}/detail`, {
    params: { number },
    signal,
  })
  const detail = response.data.data

  return {
    number: detail.number,
    date: detail.date,
    paymentDate: detail.payment_date,
    supplier: detail.supplier,
    status: detail.status,
    createdBy: detail.created_by,
    createdAt: detail.created_date,
    lines: (detail.lines ?? []).map((line) => ({
      poNumber: line.po_number,
      poDate: line.po_date,
      piNumber: line.pi_number,
      currency: line.currency,
      subtotal: line.subtotal,
      tax: line.tax,
      total: line.total,
      downPaymentPercent: line.down_payment_percent,
      downPayment: line.down_payment,
      balance: line.balance,
    })),
  }
}

/**
 * Approve atau cancel beberapa FTR sekaligus. Backend memproses tiap FTR sendiri-sendiri, jadi sebagian bisa
 * berhasil dan sebagian gagal: lihat `succeeded` dan `message` di tiap hasil.
 * reason: alasan cancel (opsional), disimpan di riwayat approval. Tidak dikirim untuk approve atau kalau kosong.
 */
export async function runPurchasingAction(
  approval: PurchasingApprovalDefinition,
  action: PurchasingAction,
  numbers: string[],
  reason = '',
): Promise<PurchasingActionResult[]> {
  const response = await backendApi.post<PurchasingActionResponseFromBackend>(`${approval.apiPath}/${action}`, {
    numbers,
    ...(action === 'cancel' && reason ? { reason } : {}),
  })

  return response.data.data.map((resultFromBackend) => ({
    number: resultFromBackend.number,
    succeeded: resultFromBackend.success,
    message: resultFromBackend.message,
  }))
}
