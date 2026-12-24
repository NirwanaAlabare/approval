import { ApprovalQueueBoard, PAYMENT_VOUCHER_LIST_QUEUE } from '@/features/approval'
import { backPathForSection } from '@/layouts/moduleGroups'

/** Pengganti halaman ap_dev/module/AP/approve-payment-voucher-list.php. Judul halaman ada di banner board. */
export function ApprovalPaymentVoucherListPage() {
  return (
    <ApprovalQueueBoard
      queue={PAYMENT_VOUCHER_LIST_QUEUE}
      backPath={backPathForSection(PAYMENT_VOUCHER_LIST_QUEUE.pagePath)}
    />
  )
}
