import { useEffect } from 'react'

import { AlertTriangleIcon, CheckIcon, XIcon } from '@/components/icons'
import { pluralize } from '@/features/approval'

import type { GeneralRequestActionOutcome } from '../types'

/** Lama pemberitahuan sukses tampil sebelum hilang sendiri. */
const AUTO_DISMISS_AFTER_MS = 4000

/**
 * Toast setelah Approve/Reject, sama dengan antrean lain: berapa yang berhasil, request yang masih menunggu approver
 * lain, dan alasan yang gagal. Kalau semuanya berhasil, toast hilang sendiri.
 */
export function GeneralRequestResultNotice({
  outcome,
  onDismiss,
}: {
  outcome: GeneralRequestActionOutcome
  onDismiss: () => void
}) {
  const succeededResults = outcome.results.filter((result) => result.succeeded)
  const failedResults = outcome.results.filter((result) => !result.succeeded)
  // Approve berhasil tapi approver kedua belum: pesannya dari backend ("Approved, waiting for the other approver").
  const waitingForOthers = succeededResults.filter((result) => result.message.includes('other approver'))
  const verb = outcome.action === 'approve' ? 'approved' : 'rejected'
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
          {pluralize(succeededResults.length, 'request')} {verb}
          {hasFailures && `, ${failedResults.length} failed`}.
        </b>
        {waitingForOthers.length > 0 && (
          <span>
            {waitingForOthers.length === 1 ? `${waitingForOthers[0].number} is` : `${waitingForOthers.length} are`}{' '}
            still waiting for the other approver.
          </span>
        )}
        {hasFailures && (
          <ul>
            {failedResults.map((result) => (
              <li key={result.id}>
                <b>{result.number}</b>: {result.message}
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
