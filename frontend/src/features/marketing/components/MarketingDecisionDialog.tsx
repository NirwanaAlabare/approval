import { useEffect, useState } from 'react'

import { pluralize } from '@/features/approval'

import {
  MARKETING_ACTION_LABELS,
  MARKETING_NOTE_MAX_LENGTH,
  type MarketingApprovalDefinition,
} from '../marketingApprovals'
import type { MarketingAction } from '../types'

const MAX_NUMBERS_SHOWN = 6

interface MarketingDecisionDialogProperties {
  approval: MarketingApprovalDefinition
  action: MarketingAction
  numbers: string[]
  isRunning: boolean
  errorMessage: string | null
  onConfirm: (note: string) => void
  onClose: () => void
}

/**
 * Kotak "Yakin?" sebelum Approve, Return to Staff, Cancel atau Unlock. Seperti di NDS, catatan wajib untuk Return to
 * Staff dan Cancel; catatan masuk ke timeline NDS dan riwayat approval. Approve dan Unlock tanpa catatan.
 */
export function MarketingDecisionDialog({
  approval,
  action,
  numbers,
  isRunning,
  errorMessage,
  onConfirm,
  onClose,
}: MarketingDecisionDialogProperties) {
  const [note, setNote] = useState('')
  const needsNote = action === 'return' || action === 'cancel'
  const canConfirm = !isRunning && (!needsNote || note.trim() !== '')

  useEffect(() => {
    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isRunning) onClose()
    }
    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isRunning, onClose])

  const shownNumbers = numbers.slice(0, MAX_NUMBERS_SHOWN)
  const hiddenCount = numbers.length - shownNumbers.length
  const confirmClassName = {
    approve: 'button button-approve',
    return: 'button button-return',
    cancel: 'button button-danger',
    unlock: 'button button-unlock',
  }[action]

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isRunning && onClose()}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="marketing-decision-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="marketing-decision-title">
          {MARKETING_ACTION_LABELS[action]} {pluralize(numbers.length, approval.documentName)}?
        </h2>
        <p>{approval.confirmationTexts[action] ?? ''}</p>

        <ul className="dialog-list">
          {shownNumbers.map((number) => (
            <li key={number}>{number}</li>
          ))}
          {hiddenCount > 0 && <li className="is-more">+{hiddenCount} more</li>}
        </ul>

        {needsNote && (
          <label className="dialog-reason">
            <span>
              Note <i>(required)</i>
            </span>
            <textarea
              rows={3}
              maxLength={MARKETING_NOTE_MAX_LENGTH}
              placeholder={
                action === 'return'
                  ? 'What should the staff fix? Shown in the NDS timeline.'
                  : 'Why is it cancelled? Shown in the NDS timeline.'
              }
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={isRunning}
              autoFocus
            />
          </label>
        )}

        {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

        <div className="dialog-actions">
          <button type="button" className="button" onClick={onClose} disabled={isRunning} autoFocus={!needsNote}>
            Go back
          </button>
          <button
            type="button"
            className={confirmClassName}
            onClick={() => onConfirm(note.trim())}
            disabled={!canConfirm}
          >
            {isRunning && <span className="spinner" />}
            {isRunning ? 'Processing...' : `Yes, ${MARKETING_ACTION_LABELS[action].toLowerCase()}`}
          </button>
        </div>
      </div>
    </div>
  )
}
