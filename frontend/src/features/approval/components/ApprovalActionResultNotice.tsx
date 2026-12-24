import { useEffect } from 'react'

import { AlertTriangleIcon, CheckIcon, XIcon } from '@/components/icons'

import { useApprovalQueueDefinition } from '../approvalQueues'
import { pluralize } from '../formatters'
import type { ApprovalActionOutcome } from '../types'

/** Lama pemberitahuan sukses tampil sebelum hilang sendiri. */
const AUTO_DISMISS_AFTER_MS = 4000

interface ApprovalActionResultNoticeProperties {
  outcome: ApprovalActionOutcome
  onDismiss: () => void
}

/**
 * Pemberitahuan setelah Approve/Cancel, tampil sebagai toast di bawah layar: berapa yang berhasil,
 * dan alasan yang gagal. Kalau semuanya berhasil, toast hilang sendiri.
 */
export function ApprovalActionResultNotice({ outcome, onDismiss }: ApprovalActionResultNoticeProperties) {
  const queue = useApprovalQueueDefinition()
  const succeededResults = outcome.results.filter((result) => result.succeeded)
  const failedResults = outcome.results.filter((result) => !result.succeeded)
  const verb = outcome.action === 'approve' ? 'approved' : 'cancelled'
  const hasFailures = failedResults.length > 0

  useEffect(() => {
    // Yang gagal tetap tampil sampai ditutup, supaya alasannya sempat dibaca.
    if (hasFailures) return
    const timer = window.setTimeout(onDismiss, AUTO_DISMISS_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [hasFailures, onDismiss, outcome])

  return (
    <div className={hasFailures ? 'result-notice is-warning' : 'result-notice'} role="status">
      <span className="result-notice-icon">
        {hasFailures ? <AlertTriangleIcon size={18} /> : <CheckIcon size={18} />}
      </span>

      <div className="result-notice-body">
        <b>
          {pluralize(succeededResults.length, queue.documentName)} {verb}
          {hasFailures && `, ${failedResults.length} failed`}.
        </b>
        {hasFailures && (
          <ul>
            {failedResults.map((result) => (
              <li key={result.plNumber}>
                <b>{result.plNumber}</b>: {result.message}
              </li>
            ))}
          </ul>
        )}
      </div>

      <button type="button" className="alert-dismiss" onClick={onDismiss} aria-label="Dismiss notification">
        <XIcon size={16} />
      </button>
    </div>
  )
}
