import type { ReactNode } from 'react'

import { AlertTriangleIcon, ClipboardCheckIcon, ClockIcon } from '@/components/icons'
import { formatWaitingTime, getWaitingSeverity } from '@/features/approval'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import type { FinanceApprovalDefinition } from '../financeApprovals'
import { getDueSeverity } from '../financeFormat'
import type { FinanceDocument } from '../types'

interface FinancePageHeadingProperties {
  approval: FinanceApprovalDefinition
  /** Data antrean untuk angka di banner. Tanpa ini banner hanya berisi judul (misalnya saat belum punya akses). */
  queueSummary?: {
    documents: FinanceDocument[]
    hasLoadedOnce: boolean
  }
}

/**
 * Judul halaman menu Finance dalam banner navy, sama dengan antrean PVL. Di HP banner kecil dengan angka ringkas; di
 * tablet dan PC banner besar dengan keterangan dan tiga kotak angka: dokumen yang menunggu, yang jatuh temponya sudah
 * lewat (payment voucher) atau yang sudah terlalu lama menunggu, dan yang paling lama menunggu.
 */
export function FinancePageHeading({ approval, queueSummary }: FinancePageHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const title = (
    <h1 id="queue-page-title">
      {approval.title}
      {approval.stageLabel && (
        <>
          {' '}
          <span className="hero-stage">{approval.stageLabel}</span>
        </>
      )}
    </h1>
  )

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone">
        {title}
        {queueSummary && <StatChips approval={approval} {...queueSummary} />}
      </section>
    )
  }

  return (
    <section className={queueSummary ? 'page-hero' : 'page-hero is-compact'}>
      <div>
        <span className="hero-kicker">
          <ClipboardCheckIcon size={14} />
          Approvals
        </span>
        {title}
        <p>{approval.heroDescription}</p>
      </div>
      {queueSummary && <Stats approval={approval} {...queueSummary} />}
    </section>
  )
}

type QueueSummary = NonNullable<FinancePageHeadingProperties['queueSummary']> & {
  approval: FinanceApprovalDefinition
}

function summarizeQueue(approval: FinanceApprovalDefinition, documents: FinanceDocument[]) {
  // Payment voucher: yang jatuh temponya sudah lewat; dokumen lain: yang sudah terlalu lama menunggu.
  const alertCount = approval.hasDueDate
    ? documents.filter((document) => getDueSeverity(document.dueDate) === 'overdue').length
    : documents.filter((document) => getWaitingSeverity(document.waitingSince) === 'overdue').length
  const alertLabel = approval.hasDueDate ? 'Past due' : 'Late'
  const alertNote = approval.hasDueDate ? 'Due date today or passed' : 'Waiting too long'
  const longestWaiting = documents.at(0) // backend mengurutkan dari yang paling lama menunggu
  const longestWaitIsOverdue =
    longestWaiting !== undefined && getWaitingSeverity(longestWaiting.waitingSince) === 'overdue'
  return { alertCount, alertLabel, alertNote, longestWaiting, longestWaitIsOverdue }
}

/** HP: angka ringkasan sebagai pil kecil dalam satu baris. */
function StatChips({ approval, documents, hasLoadedOnce }: QueueSummary) {
  const { alertCount, alertLabel, longestWaiting, longestWaitIsOverdue } = summarizeQueue(approval, documents)
  if (!hasLoadedOnce) return null

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{documents.length}</b> {documents.length === 1 ? approval.documentName : approval.pluralDocumentName}
      </span>
      {alertCount > 0 && (
        <span className="hero-chip is-alert">
          <b>{alertCount}</b> {alertLabel.toLowerCase()}
        </span>
      )}
      {longestWaiting && (
        <span className={longestWaitIsOverdue ? 'hero-chip is-alert' : 'hero-chip'}>
          Oldest <b>{formatWaitingTime(longestWaiting.waitingSince)}</b>
        </span>
      )}
    </div>
  )
}

/** Tablet dan PC: tiga kotak angka di banner. */
function Stats({ approval, documents, hasLoadedOnce }: QueueSummary) {
  const { alertCount, alertLabel, alertNote, longestWaiting, longestWaitIsOverdue } = summarizeQueue(
    approval,
    documents,
  )

  return (
    <div className="hero-stats">
      <HeroStat
        icon={<ClipboardCheckIcon size={15} />}
        label="Awaiting approval"
        value={hasLoadedOnce ? documents.length : '–'}
        note={documents.length === 1 ? approval.documentName : approval.pluralDocumentName}
      />
      <HeroStat
        icon={<AlertTriangleIcon size={15} />}
        label={alertLabel}
        value={hasLoadedOnce ? alertCount : '–'}
        note={alertNote}
        isAlert={alertCount > 0}
      />
      <HeroStat
        icon={<ClockIcon size={15} />}
        label="Oldest request"
        value={longestWaiting ? formatWaitingTime(longestWaiting.waitingSince) : '–'}
        note={longestWaiting?.displayNumber ?? 'Queue is empty'}
        isAlert={longestWaitIsOverdue}
      />
    </div>
  )
}

/** Satu angka ringkasan di dalam banner. */
function HeroStat({
  icon,
  label,
  value,
  note,
  isAlert = false,
}: {
  icon: ReactNode
  label: string
  value: ReactNode
  note: string
  isAlert?: boolean
}) {
  return (
    <div className={isAlert ? 'hero-stat is-alert' : 'hero-stat'}>
      <span className="hero-stat-label">
        {icon}
        {label}
      </span>
      <span className="hero-stat-value">{value}</span>
      <span className="hero-stat-note">{note}</span>
    </div>
  )
}
