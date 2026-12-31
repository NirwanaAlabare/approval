import { PoNonGeneralBoard, type PoNonGeneralApprovalDefinition } from '@/features/purchasing'
import { backPathForSection } from '@/layouts/moduleGroups'

/**
 * Pengganti halaman NDS Approval PO Non General - Manager / - Director, dengan tampilan antrean lain. `key` membuat
 * halaman mulai dari awal saat pindah tahap. Judul halaman ada di banner board.
 */
export function PoNonGeneralApprovalPage({ approval }: { approval: PoNonGeneralApprovalDefinition }) {
  return <PoNonGeneralBoard key={approval.id} approval={approval} backPath={backPathForSection(approval.pagePath)} />
}
