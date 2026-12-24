import { backendApi } from '@/lib/backendApi'

import { APPROVAL_QUEUES, type ApprovalQueueDefinition } from '../approvalQueues'
import type {
  ApprovalAction,
  ApprovalActionResponseFromBackend,
  ApprovalActionResult,
  ApprovalOverview,
  ApprovalOverviewResponseFromBackend,
  PaymentVoucherInList,
  PaymentVoucherList,
  PaymentVoucherListFromBackend,
  PaymentVoucherListsResponseFromBackend,
  PaymentVouchersInListResponseFromBackend,
} from '../types'

function toPaymentVoucherList(listFromBackend: PaymentVoucherListFromBackend): PaymentVoucherList {
  return {
    plNumber: listFromBackend.pl_number,
    plDate: listFromBackend.pl_date,
    description: listFromBackend.description,
    paymentVoucherCount: listFromBackend.pv_count,
    createdBy: listFromBackend.created_by,
    createdAt: listFromBackend.created_date,
    waitingSince: listFromBackend.waiting_since ?? listFromBackend.created_date,
    firstApproval: listFromBackend.first_approved_by
      ? { approvedBy: listFromBackend.first_approved_by, approvedAt: listFromBackend.first_approved_date }
      : null,
    payingAccount: listFromBackend.from_account
      ? {
          accountNumber: listFromBackend.from_account,
          name: listFromBackend.from_account_name ?? '',
          currency: listFromBackend.from_account_currency ?? '',
        }
      : null,
    totals: listFromBackend.totals ?? [],
  }
}

/** Semua dokumen yang menunggu di antrean ini, yang paling lama menunggu ada di atas. */
export async function fetchListsWaitingForApproval(queue: ApprovalQueueDefinition): Promise<PaymentVoucherList[]> {
  const response = await backendApi.get<PaymentVoucherListsResponseFromBackend>(queue.apiPath)

  return response.data.data.map(toPaymentVoucherList)
}

/** Ringkasan semua antrean approval untuk menu samping dan halaman Modules. Tidak error untuk pengguna tanpa akses. */
export async function fetchApprovalOverview(): Promise<ApprovalOverview> {
  const response = await backendApi.get<ApprovalOverviewResponseFromBackend>('/approval/overview')
  const queuesFromBackend = response.data.data.queues
  const overview: ApprovalOverview = {}

  for (const queue of APPROVAL_QUEUES) {
    const queueFromBackend = queuesFromBackend[queue.id]
    if (!queueFromBackend) continue
    overview[queue.id] = {
      hasAccess: queueFromBackend.has_access,
      waitingCount: queueFromBackend.summary?.waiting_count ?? 0,
      paymentVoucherCount: queueFromBackend.summary?.payment_voucher_count ?? 0,
      waitingSinceDates: queueFromBackend.summary?.waiting_since_dates ?? [],
    }
  }
  return overview
}

/** Payment Voucher di dalam satu dokumen. Nomornya mengandung "/", jadi dikirim sebagai query. */
export async function fetchPaymentVouchersInList(
  queue: ApprovalQueueDefinition,
  plNumber: string,
): Promise<PaymentVoucherInList[]> {
  const response = await backendApi.get<PaymentVouchersInListResponseFromBackend>(`${queue.apiPath}/details`, {
    params: { pl_number: plNumber },
  })

  return response.data.data.payment_vouchers.map((voucherFromBackend) => ({
    type: voucherFromBackend.type_pv,
    pvNumber: voucherFromBackend.pv_number,
    pvDate: voucherFromBackend.pv_date,
    supplier: voucherFromBackend.supplier,
    currency: voucherFromBackend.currency,
    total: voucherFromBackend.total,
    description: voucherFromBackend.description,
  }))
}

/**
 * Approve atau cancel beberapa dokumen sekaligus.
 * Backend memproses tiap dokumen sendiri-sendiri, jadi sebagian bisa berhasil dan sebagian gagal:
 * lihat `succeeded` dan `message` di tiap hasil.
 */
/** reason: alasan cancel (opsional), disimpan di riwayat approval. Tidak dikirim untuk approve atau kalau kosong. */
export async function runApprovalActionOnLists(
  queue: ApprovalQueueDefinition,
  action: ApprovalAction,
  plNumbers: string[],
  reason = '',
): Promise<ApprovalActionResult[]> {
  const response = await backendApi.post<ApprovalActionResponseFromBackend>(`${queue.apiPath}/${action}`, {
    pl_numbers: plNumbers,
    ...(action === 'cancel' && reason ? { reason } : {}),
  })

  return response.data.data.map((resultFromBackend) => ({
    plNumber: resultFromBackend.pl_number,
    succeeded: resultFromBackend.success,
    message: resultFromBackend.message,
  }))
}
