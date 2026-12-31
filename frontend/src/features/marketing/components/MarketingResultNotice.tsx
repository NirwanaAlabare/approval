import { useEffect } from 'react'

import { AlertTriangleIcon, CheckIcon, XIcon } from '@/components/icons'
import { pluralize } from '@/features/approval'

import type { MarketingApprovalDefinition } from '../marketingApprovals'
import type { MarketingDecisionOutcome } from '../types'

const AUTO_DISMISS_AFTER_MS = 4000

const VERBS = { approve: 'approved', return: 'returned to staff', cancel: 'cancelled', unlock: 'unlocked' }

/** Toast setelah Approve / Return / Cancel / Unlock: berapa yang berhasil, dan alasan yang dilewati (seperti pesan NDS). */
export function MarketingResultNotice({
  approval,
  outcome,
  onDismiss,
}: {
  approval: MarketingApprovalDefinition
  outcome: MarketingDecisionOutcome
  onDismiss: () => void
}) {
  const succeededCount = outcome.results.filter((result) => result.succeeded).length
  const failedResults = outcome.results.filter((result) => !result.succeeded)
  const hasFailures = failedResults.length > 0

  useEffect(() => {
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
          {pluralize(succeededCount, approval.documentName)} {VERBS[outcome.action]}
          {hasFailures && `, ${failedResults.length} skipped`}.
        </b>
        {hasFailures && (
          <ul>
            {failedResults.map((result) => (
              <li key={result.id}>
                <b>{result.number || `#${result.id}`}</b>: {result.message}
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
