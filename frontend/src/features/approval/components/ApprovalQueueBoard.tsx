import { ShieldIcon } from '@/components/icons'

import { ApprovalQueueContext, QueueBackPathContext, type ApprovalQueueDefinition } from '../approvalQueues'
import { useListsWaitingForApproval } from '../hooks/useListsWaitingForApproval'
import { ApprovalPageHeading } from './ApprovalPageHeading'
import { QueueBackLink } from './ApprovalQueueList'
import { ApprovalQueueView } from './ApprovalQueueView'

/**
 * Halaman kerja satu antrean approval (PVL, Payment List second, ...): dokumen yang menunggu, atau pesan
 * kalau belum punya akses. Definisi antreannya dipasang untuk semua komponen di dalamnya.
 * backPath = tujuan tombol Back (default halaman Modules).
 *
 *   <ApprovalQueueBoard queue={PAYMENT_LIST_SECOND_QUEUE} backPath="/modules/finance" />
 */
export function ApprovalQueueBoard({ queue, backPath = '/' }: { queue: ApprovalQueueDefinition; backPath?: string }) {
  return (
    <ApprovalQueueContext value={queue}>
      <QueueBackPathContext value={backPath}>
        {/* key: pindah ke antrean lain mulai lagi dari awal (pilihan, pencarian, halaman). */}
        <ApprovalQueueBoardContent key={queue.id} queue={queue} />
      </QueueBackPathContext>
    </ApprovalQueueContext>
  )
}

function ApprovalQueueBoardContent({ queue }: { queue: ApprovalQueueDefinition }) {
  const waitingLists = useListsWaitingForApproval(queue)

  if (waitingLists.userHasNoAccess) {
    return (
      <section className="queue-list" aria-labelledby="queue-page-title">
        <QueueBackLink />
        <ApprovalPageHeading />
        <div className="queue-empty">
          <span className="queue-empty-icon is-danger">
            <ShieldIcon size={22} />
          </span>
          <b>You don't have access to this menu yet</b>
          Ask an admin to turn on the {queue.menuName} menu for you in User Role.
        </div>
      </section>
    )
  }

  return <ApprovalQueueView waitingLists={waitingLists} />
}
