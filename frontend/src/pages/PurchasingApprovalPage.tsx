import { PurchasingApprovalBoard, type PurchasingApprovalDefinition } from '@/features/purchasing'
import { backPathForSection } from '@/layouts/moduleGroups'

/**
 * Pengganti ap_dev/module/AP/approve_ftrcbd.php dan approve_ftrdp.php, dengan tampilan antrean Finance.
 * Judul halaman ada di banner board.
 */
export function PurchasingApprovalPage({ approval }: { approval: PurchasingApprovalDefinition }) {
  return (
    <PurchasingApprovalBoard key={approval.id} approval={approval} backPath={backPathForSection(approval.pagePath)} />
  )
}
