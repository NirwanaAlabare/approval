import { MarketingApprovalBoard, type MarketingApprovalDefinition } from '@/features/marketing'
import { backPathForSection } from '@/layouts/moduleGroups'

/**
 * Pengganti tab Costing / BOM di http://.../nds/marketing/approval-center, dengan tampilan antrean Finance.
 * Judul halaman ada di banner board.
 */
export function MarketingApprovalPage({ approval }: { approval: MarketingApprovalDefinition }) {
  return (
    <MarketingApprovalBoard key={approval.id} approval={approval} backPath={backPathForSection(approval.pagePath)} />
  )
}
