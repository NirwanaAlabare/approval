import { GENERAL_REQUEST_APPROVAL, GeneralRequestBoard } from '@/features/purchasing'
import { backPathForSection } from '@/layouts/moduleGroups'

/** Pengganti halaman NDS general-request/approval, dengan tampilan antrean lain. Judul halaman ada di banner board. */
export function GeneralRequestApprovalPage() {
  return <GeneralRequestBoard backPath={backPathForSection(GENERAL_REQUEST_APPROVAL.pagePath)} />
}
