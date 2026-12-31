import { useEffect } from 'react'

import { AlertTriangleIcon, CheckIcon, XIcon } from '@/components/icons'
import { pluralize } from '@/features/approval'

import type { PoGeneralActionOutcome } from '../types'

/** Lama pemberitahuan sukses tampil sebelum hilang sendiri. */
const AUTO_DISMISS_AFTER_MS = 4000

/**
 * Toast setelah Approve/Return, sama dengan antrean lain: berapa yang berhasil, berapa yang juga tersimpan di
 * Signalbit (approve Director), dan alasan yang gagal. Kalau semuanya berhasil, toast hilang sendiri.
 */
export function PoGeneralResultNotice({
  outcome,
  onDismiss,
}: {
  outcome: PoGeneralActionOutcome
  onDismiss: () => void
}) {
  const succeededResults = outcome.results.filter((result) => result.succeeded)
  const failedResults = outcome.results.filter((result) => !result.succeeded)
  const savedInSignalbitCount = succeededResults.filter((result) => result.savedInSignalbit).length
  const verb = outcome.action === 'approve' ? 'approved' : 'returned'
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
          {pluralize(succeededResults.length, 'PO')} {verb}
          {hasFailures && `, ${failedResults.length} failed`}.
        </b>
        {savedInSignalbitCount > 0 && (
          <span>
            {savedInSignalbitCount === succeededResults.length ? 'Also' : `${savedInSignalbitCount} also`} saved to
            Signalbit.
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
