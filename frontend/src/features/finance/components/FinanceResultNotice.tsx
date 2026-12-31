import { useEffect } from 'react'

import { AlertTriangleIcon, CheckIcon, XIcon } from '@/components/icons'
import { pluralize } from '@/features/approval'

import type { FinanceApprovalDefinition } from '../financeApprovals'
import type { FinanceActionOutcome } from '../types'

/** Lama pemberitahuan sukses tampil sebelum hilang sendiri. */
const AUTO_DISMISS_AFTER_MS = 4000

/**
 * Toast setelah Approve/Cancel, sama dengan antrean Finance: berapa yang berhasil, dan alasan yang gagal.
 * Kalau semuanya berhasil, toast hilang sendiri.
 */
export function FinanceResultNotice({
  approval,
  outcome,
  onDismiss,
}: {
  approval: FinanceApprovalDefinition
  outcome: FinanceActionOutcome
  onDismiss: () => void
}) {
  const succeededCount = outcome.results.filter((result) => result.succeeded).length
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
          {pluralize(succeededCount, approval.documentName, approval.pluralDocumentName)} {verb}
          {hasFailures && `, ${failedResults.length} failed`}.
        </b>
        {hasFailures && (
          <ul>
            {failedResults.map((result) => (
              <li key={result.number}>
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
