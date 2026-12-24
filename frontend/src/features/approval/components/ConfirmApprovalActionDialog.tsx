import { useEffect, useState } from 'react'

import { useApprovalQueueDefinition } from '../approvalQueues'
import { pluralize } from '../formatters'
import type { ApprovalAction } from '../types'

const MAX_NUMBERS_SHOWN = 6
/** Sama dengan batas di backend (ListCancelInput.reason). */
const REASON_MAX_LENGTH = 500

interface ConfirmApprovalActionDialogProperties {
  action: ApprovalAction
  plNumbers: string[]
  isRunning: boolean
  errorMessage: string | null
  /** reason: alasan cancel yang diketik (boleh kosong); selalu kosong untuk approve. */
  onConfirm: (reason: string) => void
  onClose: () => void
}

/**
 * Kotak "Yakin?" sebelum Approve atau Cancel dijalankan (kotak putih ringkas seperti prototipe "Approval HP").
 * Cancel punya kolom alasan opsional, yang disimpan di riwayat approval.
 */
export function ConfirmApprovalActionDialog({
  action,
  plNumbers,
  isRunning,
  errorMessage,
  onConfirm,
  onClose,
}: ConfirmApprovalActionDialogProperties) {
  const queue = useApprovalQueueDefinition()
  const isApprove = action === 'approve'
  const [reason, setReason] = useState('')

  useEffect(() => {
    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isRunning) onClose()
    }

    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isRunning, onClose])

  const shownNumbers = plNumbers.slice(0, MAX_NUMBERS_SHOWN)
  const hiddenCount = plNumbers.length - shownNumbers.length

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isRunning && onClose()}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-approval-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-approval-title">
          {isApprove ? 'Approve' : 'Cancel'} {pluralize(plNumbers.length, queue.documentName)}?
        </h2>
        <p>{isApprove ? queue.approveConfirmationText : queue.cancelConfirmationText}</p>

        <ul className="dialog-list">
          {shownNumbers.map((plNumber) => (
            <li key={plNumber}>{plNumber}</li>
          ))}
          {hiddenCount > 0 && <li className="is-more">+{hiddenCount} more</li>}
        </ul>

        {!isApprove && (
          <label className="dialog-reason">
            <span>
              Reason <i>(optional)</i>
            </span>
            <textarea
              rows={3}
              maxLength={REASON_MAX_LENGTH}
              placeholder="Why is it cancelled? Saved in the approval history."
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
            {isRunning ? 'Processing...' : isApprove ? 'Yes, approve' : 'Yes, cancel'}
          </button>
        </div>
      </div>
    </div>
  )
}
