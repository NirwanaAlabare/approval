import { PoGeneralBoard, type PoGeneralApprovalDefinition } from '@/features/purchasing'
import { backPathForSection } from '@/layouts/moduleGroups'

/**
 * Pengganti halaman NDS Approval PO General - Manager / - Director, dengan tampilan antrean lain. `key` membuat
 * halaman mulai dari awal saat pindah tahap. Judul halaman ada di banner board.
 */
export function PoGeneralApprovalPage({ approval }: { approval: PoGeneralApprovalDefinition }) {
  return <PoGeneralBoard key={approval.id} approval={approval} backPath={backPathForSection(approval.pagePath)} />
}
