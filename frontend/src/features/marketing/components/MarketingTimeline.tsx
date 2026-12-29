import { useEffect, useState } from 'react'

import { formatDateTime } from '@/features/approval'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchMarketingTimeline } from '../api/marketingApprovalApi'
import type { MarketingApprovalDefinition } from '../marketingApprovals'
import type { MarketingTimelineEntry } from '../types'

/** Warna titik per aksi di timeline. */
function toneOfAction(action: string | null): string {
  switch (action) {
    case 'approved':
    case 'ready':
    case 'relocked':
      return 'is-approved'
    case 'return':
      return 'is-returned'
    case 'cancel':
    case 'unlock_cancelled':
      return 'is-cancelled'
    case 'unlocked':
    case 'unlock_requested':
      return 'is-unlocked'
    default:
      return ''
  }
}

/** Timeline Costing dari NDS (process_logs), seperti panah di baris Approval Center NDS. Dimuat saat dibuka. */
export function MarketingTimeline({
  approval,
  documentId,
}: {
  approval: MarketingApprovalDefinition
  documentId: number
}) {
  const [entries, setEntries] = useState<MarketingTimelineEntry[] | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let componentIsStillOpen = true
    fetchMarketingTimeline(approval, documentId)
      .then((timeline) => componentIsStillOpen && setEntries(timeline))
      .catch((error: unknown) => componentIsStillOpen && setErrorMessage(getReadableErrorMessage(error)))
    return () => {
      componentIsStillOpen = false
    }
  }, [approval, documentId])

  if (errorMessage) return <p className="mkt-timeline-message is-error">{errorMessage}</p>
  if (!entries) return <p className="mkt-timeline-message">Loading the timeline...</p>
  if (entries.length === 0) return <p className="mkt-timeline-message">No timeline yet.</p>

  return (
    <ol className="mkt-timeline">
      {entries.map((entry) => (
        <li key={entry.id} className={toneOfAction(entry.action)}>
          <time>{formatDateTime(entry.at)}</time>
          <div>
            <p>{entry.description || '-'}</p>
            <small>
              {entry.type && <span className="mkt-timeline-type">{entry.type.replace(/_/g, ' ')}</span>}
              {entry.bySystem ? 'System' : entry.user}
            </small>
          </div>
        </li>
      ))}
    </ol>
  )
}
