import { useEffect, useState } from 'react'

import { pluralize } from '@/features/approval'

import type { FinanceApprovalDefinition } from '../financeApprovals'
import type { FinanceAction } from '../types'

const MAX_NUMBERS_SHOWN = 6
/** Sama dengan batas di backend (FinanceCancelInput.reason). */
const REASON_MAX_LENGTH = 500

interface FinanceDecisionDialogProperties {
  approval: FinanceApprovalDefinition
  action: FinanceAction
  numbers: string[]
  isRunning: boolean
  errorMessage: string | null
  /** reason: alasan cancel yang diketik (boleh kosong); selalu kosong untuk approve. */
  onConfirm: (reason: string) => void
  onClose: () => void
}

/**
 * Kotak "Yakin?" sebelum Approve atau Cancel, sama dengan antrean Finance. Cancel punya kolom alasan opsional, yang
 * disimpan di riwayat approval (SignalBit tidak punya kolom untuk alasan).
 */
export function FinanceDecisionDialog({
  approval,
  action,
  numbers,
  isRunning,
  errorMessage,
  onConfirm,
  onClose,
}: FinanceDecisionDialogProperties) {
  const isApprove = action === 'approve'
  const [reason, setReason] = useState('')

  useEffect(() => {
    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isRunning) onClose()
    }

    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isRunning, onClose])

  const shownNumbers = numbers.slice(0, MAX_NUMBERS_SHOWN)
  const hiddenCount = numbers.length - shownNumbers.length

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isRunning && onClose()}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="finance-decision-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="finance-decision-title">
          {isApprove ? 'Approve' : 'Cancel'} {pluralize(numbers.length, approval.documentName, approval.pluralDocumentName)}?
        </h2>
        <p>{isApprove ? approval.approveConfirmationText : approval.cancelConfirmationText}</p>

        <ul className="dialog-list">
          {shownNumbers.map((number) => (
            <li key={number}>{number}</li>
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
