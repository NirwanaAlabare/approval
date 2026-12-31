import { useEffect, useState } from 'react'

import { formatAmount, pluralize } from '@/features/approval'

import { addCurrencyTotals, sumEstimatedTotals } from '../generalRequests'
import type { GeneralRequest, GeneralRequestAction } from '../types'

const MAX_NUMBERS_SHOWN = 6
/** Sama dengan batas di backend (GeneralRequestRejectInput.reason). */
const REASON_MAX_LENGTH = 500

interface GeneralRequestDecisionDialogProperties {
  action: GeneralRequestAction
  requests: GeneralRequest[]
  isRunning: boolean
  errorMessage: string | null
  /** reason: alasan reject yang diketik (boleh kosong); selalu kosong untuk approve. */
  onConfirm: (reason: string) => void
  onClose: () => void
}

/**
 * Kotak "Yakin?" sebelum Approve atau Reject, sama dengan antrean lain. Seperti NDS, kotak approve menampilkan nomor
 * request dan total perkiraannya per mata uang. Reject punya kolom alasan opsional yang hanya disimpan di riwayat
 * approval (NDS tidak menyimpan alasan).
 */
export function GeneralRequestDecisionDialog({
  action,
  requests,
  isRunning,
  errorMessage,
  onConfirm,
  onClose,
}: GeneralRequestDecisionDialogProperties) {
  const isApprove = action === 'approve'
  const [reason, setReason] = useState('')

  useEffect(() => {
    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isRunning) onClose()
    }

    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isRunning, onClose])

  const shownRequests = requests.slice(0, MAX_NUMBERS_SHOWN)
  const hiddenCount = requests.length - shownRequests.length
  const totalsPerRequest = requests.map((request) => sumEstimatedTotals(request.items))
  const totals = addCurrencyTotals(totalsPerRequest)
  const withoutPriceCount = totalsPerRequest.filter((requestTotals) => requestTotals.length === 0).length
  const totalText = [
    totals.map(({ currency, total }) => `${currency} ${formatAmount(total)}`.trim()).join(' · '),
    withoutPriceCount > 0 && `${withoutPriceCount} without price`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isRunning && onClose()}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="gr-decision-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="gr-decision-title">
          {isApprove ? 'Approve' : 'Reject'} {pluralize(requests.length, 'request')}?
        </h2>
        <p>
          {isApprove
            ? 'When every approver of a request has approved, it goes to Purchasing to be made into a PO.'
            : 'The status will change to Rejected. The requester can make the request again.'}
        </p>

        <ul className="dialog-list">
          {shownRequests.map((request) => (
            <li key={request.id}>{request.number}</li>
          ))}
          {hiddenCount > 0 && <li className="is-more">+{hiddenCount} more</li>}
        </ul>
        {totalText && <p className="gr-dialog-total">Estimated total {totalText}</p>}

        {!isApprove && (
          <label className="dialog-reason">
            <span>
              Reason <i>(optional)</i>
            </span>
            <textarea
              rows={3}
              maxLength={REASON_MAX_LENGTH}
              placeholder="Why is it rejected? Saved in the approval history."
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={isRunning}
            />
          </label>
        )}

        {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose} disabled={isRunning} autoFocus>
            Go back
          </button>
          <button
            type="button"
            className={isApprove ? 'button button-approve' : 'button button-danger'}
            onClick={() => onConfirm(isApprove ? '' : reason.trim())}
            disabled={isRunning}
          >
            {isRunning && <span className="spinner" />}
            {isRunning ? 'Processing...' : isApprove ? 'Yes, approve' : 'Yes, reject'}
          </button>
        </div>
      </div>
    </div>
  )
}
