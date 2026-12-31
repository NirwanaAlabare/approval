import { backendApi } from '@/lib/backendApi'

import type { FinanceApprovalDefinition } from '../financeApprovals'
import type {
  FinanceAction,
  FinanceActionResponseFromBackend,
  FinanceActionResult,
  FinanceDocument,
  FinanceDocumentDetail,
  FinanceDocumentDetailResponseFromBackend,
  FinanceDocumentsResponseFromBackend,
} from '../types'

/** Semua dokumen yang menunggu approval di menu ini, yang paling lama menunggu ada di atas. */
export async function fetchFinanceDocuments(approval: FinanceApprovalDefinition): Promise<FinanceDocument[]> {
  const response = await backendApi.get<FinanceDocumentsResponseFromBackend>(approval.apiPath)

  return response.data.data.map((documentFromBackend) => ({
    number: documentFromBackend.number,
    displayNumber: documentFromBackend.display_number || documentFromBackend.number,
    type: documentFromBackend.type,
    date: documentFromBackend.date,
    party: documentFromBackend.party,
    description: documentFromBackend.description,
    references: documentFromBackend.references ?? [],
    createdBy: documentFromBackend.created_by,
    createdAt: documentFromBackend.created_date,
    waitingSince: documentFromBackend.waiting_since,
    totals: documentFromBackend.totals ?? [],
    dueDate: documentFromBackend.due_date,
  }))
}

/** Satu dokumen dengan baris-barisnya. Nomornya mengandung "/", jadi dikirim sebagai query. */
export async function fetchFinanceDocumentDetail(
  approval: FinanceApprovalDefinition,
  number: string,
  signal?: AbortSignal,
): Promise<FinanceDocumentDetail> {
  const response = await backendApi.get<FinanceDocumentDetailResponseFromBackend>(`${approval.apiPath}/detail`, {
    params: { number },
    signal,
  })
  const detail = response.data.data

  return {
    number: detail.number,
    status: detail.status,
    facts: detail.facts ?? [],
    tables: (detail.tables ?? []).map((table) => ({
      title: table.title,
      columns: table.columns ?? [],
      lines: table.lines ?? [],
    })),
    summary: (detail.summary ?? []).map((line) => ({
      label: line.label,
      currency: line.currency,
      amount: line.amount,
      isMain: line.is_main,
    })),
  }
}

/**
 * Approve atau cancel beberapa dokumen sekaligus. Backend memproses tiap dokumen sendiri-sendiri, jadi sebagian bisa
 * berhasil dan sebagian gagal: lihat `succeeded` dan `message` di tiap hasil.
 * reason: alasan cancel (opsional), disimpan di riwayat approval. Tidak dikirim untuk approve atau kalau kosong.
 */
export async function runFinanceAction(
  approval: FinanceApprovalDefinition,
  action: FinanceAction,
  numbers: string[],
  reason = '',
): Promise<FinanceActionResult[]> {
  const response = await backendApi.post<FinanceActionResponseFromBackend>(`${approval.apiPath}/${action}`, {
    numbers,
    ...(action === 'cancel' && reason ? { reason } : {}),
  })

  return response.data.data.map((resultFromBackend) => ({
    number: resultFromBackend.number,
    succeeded: resultFromBackend.success,
    message: resultFromBackend.message,
  }))
}
