import { FinanceApprovalBoard, type FinanceApprovalDefinition } from '@/features/finance'
import { backPathForSection } from '@/layouts/moduleGroups'

/**
 * Pengganti halaman approval Finance di ap_dev/module/AP (Payment Regular, Payment Voucher AP, Payment Voucher Expense,
 * Incoming / Outgoing Bank, Petty Cash In / Out), dengan tampilan antrean Finance. Judul halaman ada di banner board.
 */
export function FinanceApprovalPage({ approval }: { approval: FinanceApprovalDefinition }) {
  return <FinanceApprovalBoard key={approval.id} approval={approval} backPath={backPathForSection(approval.pagePath)} />
}
