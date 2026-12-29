import type { ReactNode } from 'react'

import { ClipboardCheckIcon, ClockIcon, FileStackIcon } from '@/components/icons'
import { formatWaitingTime, getWaitingSeverity } from '@/features/approval'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import type { PurchasingApprovalDefinition } from '../purchasingApprovals'
import type { FtrDocument } from '../types'

interface PurchasingPageHeadingProperties {
  approval: PurchasingApprovalDefinition
  /** Data antrean untuk angka di banner. Tanpa ini banner hanya berisi judul (misalnya saat belum punya akses). */
  queueSummary?: {
    ftrs: FtrDocument[]
    hasLoadedOnce: boolean
  }
}

/**
 * Judul halaman FTR CBD / FTR DP dalam banner navy, sama dengan antrean Finance. Di HP banner kecil dengan angka
 * ringkas; di tablet dan PC banner besar dengan keterangan dan tiga kotak angka: FTR yang menunggu, jumlah PO di
 * dalamnya, dan yang paling lama menunggu.
 */
export function PurchasingPageHeading({ approval, queueSummary }: PurchasingPageHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const title = <h1 id="queue-page-title">{approval.title}</h1>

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

type QueueSummary = NonNullable<PurchasingPageHeadingProperties['queueSummary']> & {
  approval: PurchasingApprovalDefinition
}

function summarizeQueue(ftrs: FtrDocument[]) {
  const poCount = ftrs.reduce((sum, ftr) => sum + ftr.poNumbers.length, 0)
  const longestWaiting = ftrs.at(0) // backend mengurutkan dari yang paling lama menunggu
  const longestWaitIsOverdue =
    longestWaiting !== undefined && getWaitingSeverity(longestWaiting.createdAt) === 'overdue'
  return { poCount, longestWaiting, longestWaitIsOverdue }
}

/** HP: angka ringkasan sebagai pil kecil dalam satu baris. */
function StatChips({ approval, ftrs, hasLoadedOnce }: QueueSummary) {
  const { poCount, longestWaiting, longestWaitIsOverdue } = summarizeQueue(ftrs)
  if (!hasLoadedOnce) return null

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{ftrs.length}</b> {ftrs.length === 1 ? approval.documentName : `${approval.documentName}s`}
      </span>
      <span className="hero-chip">
        <b>{poCount}</b> {poCount === 1 ? 'PO' : 'POs'}
      </span>
      {longestWaiting && (
        <span className={longestWaitIsOverdue ? 'hero-chip is-alert' : 'hero-chip'}>
          Oldest <b>{formatWaitingTime(longestWaiting.createdAt)}</b>
        </span>
      )}
    </div>
  )
}

/** Tablet dan PC: tiga kotak angka di banner. */
function Stats({ approval, ftrs, hasLoadedOnce }: QueueSummary) {
  const { poCount, longestWaiting, longestWaitIsOverdue } = summarizeQueue(ftrs)

  return (
    <div className="hero-stats">
      <HeroStat
        icon={<ClipboardCheckIcon size={15} />}
        label="Awaiting approval"
        value={hasLoadedOnce ? ftrs.length : '–'}
        note={ftrs.length === 1 ? approval.documentName : `${approval.documentName}s`}
      />
      <HeroStat
        icon={<FileStackIcon size={15} />}
        label="Purchase orders"
        value={hasLoadedOnce ? poCount : '–'}
        note={`Across all waiting ${approval.documentName}s`}
      />
      <HeroStat
        icon={<ClockIcon size={15} />}
        label="Oldest request"
        value={longestWaiting ? formatWaitingTime(longestWaiting.createdAt) : '–'}
        note={longestWaiting?.number ?? 'Queue is empty'}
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
