import { ApprovalQueueBoard, PAYMENT_LIST_SECOND_QUEUE } from '@/features/approval'
import { backPathForSection } from '@/layouts/moduleGroups'

/** Pengganti halaman ap_dev/module/AP/approve-payment-list-second.php. Judul halaman ada di banner board. */
export function ApprovalPaymentListSecondPage() {
  return (
    <ApprovalQueueBoard
      queue={PAYMENT_LIST_SECOND_QUEUE}
      backPath={backPathForSection(PAYMENT_LIST_SECOND_QUEUE.pagePath)}
    />
  )
}
