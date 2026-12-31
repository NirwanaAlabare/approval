import { useEffect } from 'react'

import { AlertTriangleIcon, CheckIcon, XIcon } from '@/components/icons'
import { pluralize } from '@/features/approval'

import type { PoNonGeneralAction, PoNonGeneralActionOutcome } from '../types'

/** Lama pemberitahuan sukses tampil sebelum hilang sendiri. */
const AUTO_DISMISS_AFTER_MS = 4000

const VERBS: Record<PoNonGeneralAction, string> = { approve: 'approved', cancel: 'cancelled', unlock: 'unlocked' }

/** Apa yang terjadi di Signalbit untuk PO yang ikut berubah di sana. */
const SIGNALBIT_CHANGES: Record<PoNonGeneralAction, string> = {
  approve: 'sent to Signalbit',
  cancel: 'cancelled in Signalbit',
  unlock: 'back to Waiting in Signalbit',
}

/**
 * Toast setelah Approve / Cancel / Unlock, sama dengan antrean lain: berapa yang berhasil, berapa yang juga berubah
 * di Signalbit, dan alasan yang gagal. Kalau semuanya berhasil, toast hilang sendiri.
 */
export function PoNonGeneralResultNotice({
  outcome,
  onDismiss,
}: {
  outcome: PoNonGeneralActionOutcome
  onDismiss: () => void
}) {
  const succeededResults = outcome.results.filter((result) => result.succeeded)
  const failedResults = outcome.results.filter((result) => !result.succeeded)
  const signalbitChangedCount = succeededResults.filter((result) => result.signalbitChanged).length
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
          {pluralize(succeededResults.length, 'PO')} {VERBS[outcome.action]}
          {hasFailures && `, ${failedResults.length} failed`}.
        </b>
        {signalbitChangedCount > 0 && (
          <span>
            {signalbitChangedCount === succeededResults.length ? 'Also' : `${signalbitChangedCount} also`}{' '}
            {SIGNALBIT_CHANGES[outcome.action]}.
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
