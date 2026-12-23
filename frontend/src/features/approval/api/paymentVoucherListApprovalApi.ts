import { backendApi } from '@/lib/backendApi'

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
    totals: listFromBackend.totals ?? [],
  }
}

/** Semua PVL berstatus Draft yang menunggu approval, yang paling lama dibuat ada di atas. */
export async function fetchPaymentVoucherListsWaitingForApproval(): Promise<PaymentVoucherList[]> {
  const response = await backendApi.get<PaymentVoucherListsResponseFromBackend>('/approval/payment-voucher-lists')

  return response.data.data.map(toPaymentVoucherList)
}

/** Ringkasan antrean approval untuk badge navbar dan Dashboard. Tidak error untuk pengguna tanpa akses. */
export async function fetchApprovalOverview(): Promise<ApprovalOverview> {
  const response = await backendApi.get<ApprovalOverviewResponseFromBackend>('/approval/overview')
  const lists = response.data.data.payment_voucher_lists

  return {
    hasAccess: response.data.data.has_access,
    waitingCount: lists?.waiting_count ?? 0,
    paymentVoucherCount: lists?.payment_voucher_count ?? 0,
    oldestPlNumber: lists?.oldest_pl_number ?? '',
    oldestCreatedAt: lists?.oldest_created_date ?? null,
  }
}

/** Payment Voucher di dalam satu PVL. Nomor PVL mengandung "/", jadi dikirim sebagai query. */
export async function fetchPaymentVouchersInList(plNumber: string): Promise<PaymentVoucherInList[]> {
  const response = await backendApi.get<PaymentVouchersInListResponseFromBackend>(
    '/approval/payment-voucher-lists/details',
    { params: { pl_number: plNumber } },
  )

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
 * Approve atau cancel beberapa PVL sekaligus.
 * Backend memproses tiap PVL sendiri-sendiri, jadi sebagian bisa berhasil dan sebagian gagal:
 * lihat `succeeded` dan `message` di tiap hasil.
 */
export async function runApprovalActionOnPaymentVoucherLists(
  action: ApprovalAction,
  plNumbers: string[],
): Promise<ApprovalActionResult[]> {
  const response = await backendApi.post<ApprovalActionResponseFromBackend>(
    `/approval/payment-voucher-lists/${action}`,
    { pl_numbers: plNumbers },
  )

  return response.data.data.map((resultFromBackend) => ({
    plNumber: resultFromBackend.pl_number,
    succeeded: resultFromBackend.success,
    message: resultFromBackend.message,
  }))
}
