import { useEffect, useState } from 'react'

import { formatAmount, pluralize } from '@/features/approval'

import { addPoTotals, type PoGeneralApprovalDefinition } from '../poGeneral'
import type { PoGeneral, PoGeneralAction } from '../types'

const MAX_NUMBERS_SHOWN = 6
/** Sama dengan batas di backend (PoGeneralReturnInput.reason). */
const REASON_MAX_LENGTH = 500

interface PoGeneralDecisionDialogProperties {
  approval: PoGeneralApprovalDefinition
  action: PoGeneralAction
  pos: PoGeneral[]
  isRunning: boolean
  errorMessage: string | null
  /** reason: alasan return yang diketik (boleh kosong); selalu kosong untuk approve. */
  onConfirm: (reason: string) => void
  onClose: () => void
}

/**
 * Kotak "Yakin?" sebelum Approve atau Return, sama dengan antrean lain. Seperti NDS, kotaknya menampilkan nomor PO;
 * di sini ditambah totalnya. Return punya kolom alasan opsional yang hanya disimpan di riwayat approval (NDS tidak
 * menyimpan alasan).
 */
export function PoGeneralDecisionDialog({
  approval,
  action,
  pos,
  isRunning,
  errorMessage,
  onConfirm,
  onClose,
}: PoGeneralDecisionDialogProperties) {
  const isApprove = action === 'approve'
  const [reason, setReason] = useState('')

  useEffect(() => {
    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isRunning) onClose()
    }

    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isRunning, onClose])

  const shownPos = pos.slice(0, MAX_NUMBERS_SHOWN)
  const hiddenCount = pos.length - shownPos.length
  const totalText = addPoTotals(pos)
    .map(({ currency, total }) => `${currency} ${formatAmount(total)}`)
    .join(' · ')

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isRunning && onClose()}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pog-decision-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="pog-decision-title">
          {isApprove ? 'Approve' : 'Return'} {pluralize(pos.length, 'PO')}?
        </h2>
        <p>
          {isApprove
            ? approval.approveDescription
            : 'The PO goes back to its maker (Returned) to be fixed and submitted again.'}
        </p>

        <ul className="dialog-list">
          {shownPos.map((po) => (
            <li key={po.id}>{po.number}</li>
          ))}
          {hiddenCount > 0 && <li className="is-more">+{hiddenCount} more</li>}
        </ul>
        {totalText && <p className="gr-dialog-total">Total {totalText}</p>}

        {!isApprove && (
          <label className="dialog-reason">
            <span>
              Reason <i>(optional)</i>
            </span>
            <textarea
              rows={3}
              maxLength={REASON_MAX_LENGTH}
              placeholder="What should be fixed? Saved in the approval history."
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
            {isRunning ? 'Processing...' : isApprove ? 'Yes, approve' : 'Yes, return'}
          </button>
        </div>
      </div>
    </div>
  )
}
