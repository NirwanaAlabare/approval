import { ShieldIcon } from '@/components/icons'

import { usePaymentVoucherListsWaitingForApproval } from '../hooks/usePaymentVoucherListsWaitingForApproval'
import { ApprovalPageHeading } from './ApprovalPageHeading'
import { BackToModulesLink } from './ApprovalQueueList'
import { ApprovalQueueView } from './ApprovalQueueView'

/** Halaman kerja approval Payment Voucher List: antrean PVL Draft yang menunggu, atau pesan kalau belum punya akses. */
export function PaymentVoucherListApprovalBoard() {
  const queue = usePaymentVoucherListsWaitingForApproval()

  if (queue.userHasNoAccess) {
    return (
      <section className="queue-list" aria-labelledby="queue-page-title">
        <BackToModulesLink />
        <ApprovalPageHeading />
        <div className="queue-empty">
          <span className="queue-empty-icon is-danger">
            <ShieldIcon size={22} />
          </span>
          <b>You don't have access to this menu yet</b>
          Approval rights are managed in SignalBit (menu Approval Payment Voucher List). Ask a SignalBit admin to add
          your NDS username to that menu.
        </div>
      </section>
    )
  }

  return <ApprovalQueueView queue={queue} />
}
