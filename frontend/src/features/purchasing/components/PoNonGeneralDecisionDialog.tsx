import { useEffect, useState } from 'react'

import { formatAmount, pluralize } from '@/features/approval'

import { addPoNonGeneralTotals, type PoNonGeneralApprovalDefinition } from '../poNonGeneral'
import type { PoNonGeneral, PoNonGeneralAction } from '../types'

const MAX_NUMBERS_SHOWN = 6
/** Sama dengan batas di backend (PoNonGeneralCancelInput.reason). */
const REASON_MAX_LENGTH = 500

/** Judul, keterangan dan tombol per aksi, artinya sama dengan kotak konfirmasi NDS. */
const ACTION_TEXTS: Record<
  PoNonGeneralAction,
  { verb: string; confirmLabel: string; buttonClassName: string; description?: string }
> = {
  approve: { verb: 'Approve', confirmLabel: 'Yes, approve', buttonClassName: 'button button-approve' },
  cancel: {
    verb: 'Cancel',
    confirmLabel: 'Yes, cancel',
    buttonClassName: 'button button-danger',
    description:
      'They are cancelled and cannot be processed any more. A PO already in Signalbit is cancelled there too. A PO whose goods the warehouse already started receiving cannot be cancelled.',
  },
  unlock: {
    verb: 'Unlock',
    confirmLabel: 'Yes, unlock',
    buttonClassName: 'button button-approve',
    description:
      'They go back to the PO maker to be revised (Return to Staff). In Signalbit they go back to Waiting. A PO whose goods the warehouse already started receiving cannot be unlocked.',
  },
}

interface PoNonGeneralDecisionDialogProperties {
  approval: PoNonGeneralApprovalDefinition
  action: PoNonGeneralAction
  pos: PoNonGeneral[]
  isRunning: boolean
  errorMessage: string | null
  /** reason: alasan cancel yang diketik (boleh kosong); selalu kosong untuk approve dan unlock. */
  onConfirm: (reason: string) => void
  onClose: () => void
}

/**
 * Kotak "Yakin?" sebelum Approve, Cancel atau Unlock, sama dengan antrean lain. Seperti NDS, kotaknya menampilkan
 * nomor PO; di sini ditambah totalnya. Cancel punya kolom alasan opsional yang hanya disimpan di riwayat approval
 * (NDS tidak menyimpan alasan dari halaman approval).
 */
export function PoNonGeneralDecisionDialog({
  approval,
  action,
  pos,
  isRunning,
  errorMessage,
  onConfirm,
  onClose,
}: PoNonGeneralDecisionDialogProperties) {
  const texts = ACTION_TEXTS[action]
  const asksReason = action === 'cancel'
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
  const totalText = addPoNonGeneralTotals(pos)
    .map(({ currency, total }) => `${currency} ${formatAmount(total)}`)
    .join(' · ')

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isRunning && onClose()}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pon-decision-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="pon-decision-title">
          {texts.verb} {pluralize(pos.length, 'PO')}?
        </h2>
        <p>{texts.description ?? approval.approveDescription}</p>

        <ul className="dialog-list">
          {shownPos.map((po) => (
            <li key={po.id}>{po.number}</li>
          ))}
          {hiddenCount > 0 && <li className="is-more">+{hiddenCount} more</li>}
        </ul>
        {totalText && <p className="gr-dialog-total">Total {totalText}</p>}

        {asksReason && (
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
            className={texts.buttonClassName}
            onClick={() => onConfirm(asksReason ? reason.trim() : '')}
            disabled={isRunning}
          >
            {isRunning && <span className="spinner" />}
            {isRunning ? 'Processing...' : texts.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
