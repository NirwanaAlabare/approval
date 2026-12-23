import { useEffect } from 'react'

import { pluralize } from '../formatters'
import type { ApprovalAction } from '../types'

const MAX_NUMBERS_SHOWN = 6

interface ConfirmApprovalActionDialogProperties {
  action: ApprovalAction
  plNumbers: string[]
  isRunning: boolean
  errorMessage: string | null
  onConfirm: () => void
  onClose: () => void
}

/** Kotak "Yakin?" sebelum Approve atau Cancel dijalankan (kotak putih ringkas seperti prototipe "Approval HP"). */
export function ConfirmApprovalActionDialog({
  action,
  plNumbers,
  isRunning,
  errorMessage,
  onConfirm,
  onClose,
}: ConfirmApprovalActionDialogProperties) {
  const isApprove = action === 'approve'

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
          {isApprove ? 'Approve' : 'Cancel'} {pluralize(plNumbers.length, 'Payment Voucher List')}?
        </h2>
        <p>
          {isApprove
            ? 'The status will change to APPROVED. An approved PVL can no longer be cancelled.'
            : 'The status will change to Cancel, and its payment vouchers can be added to a new PVL.'}
        </p>

        <ul className="dialog-list">
          {shownNumbers.map((plNumber) => (
            <li key={plNumber}>{plNumber}</li>
          ))}
          {hiddenCount > 0 && <li className="is-more">+{hiddenCount} more</li>}
        </ul>

        {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose} disabled={isRunning} autoFocus>
            Go back
          </button>
          <button
            type="button"
            className={isApprove ? 'button button-approve' : 'button button-danger'}
            onClick={onConfirm}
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
