import { ApprovalQueueBoard, PAYMENT_LIST_FIRST_QUEUE } from '@/features/approval'
import { backPathForSection } from '@/layouts/moduleGroups'

/** Pengganti halaman ap_dev/module/AP/approve-payment-list-first.php. Judul halaman ada di banner board. */
export function ApprovalPaymentListFirstPage() {
  return (
    <ApprovalQueueBoard
      queue={PAYMENT_LIST_FIRST_QUEUE}
      backPath={backPathForSection(PAYMENT_LIST_FIRST_QUEUE.pagePath)}
    />
  )
}
