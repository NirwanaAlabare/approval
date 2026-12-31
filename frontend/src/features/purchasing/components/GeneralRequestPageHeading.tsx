import type { ReactNode } from 'react'

import { AlertTriangleIcon, ClipboardCheckIcon, ClockIcon } from '@/components/icons'
import { formatWaitingTime, getWaitingSeverity } from '@/features/approval'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import { GENERAL_REQUEST_APPROVAL, getNeededDateUrgency } from '../generalRequests'
import type { GeneralRequest } from '../types'

interface GeneralRequestPageHeadingProperties {
  /** Data untuk angka di banner. Tanpa ini banner hanya berisi judul (misalnya saat belum punya akses). */
  summary?: {
    requests: GeneralRequest[]
    hasLoadedOnce: boolean
  }
}

/**
 * Judul halaman General Request dalam banner navy, sama dengan antrean lain. Di HP banner kecil dengan angka ringkas;
 * di tablet dan PC banner besar dengan keterangan dan tiga kotak angka: request yang menunggu keputusan user ini,
 * yang tanggal butuhnya sudah lewat atau paling lama 3 hari lagi, dan yang paling lama menunggu.
 */
export function GeneralRequestPageHeading({ summary }: GeneralRequestPageHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const title = <h1 id="queue-page-title">{GENERAL_REQUEST_APPROVAL.title}</h1>

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone">
        {title}
        {summary && <StatChips {...summary} />}
      </section>
    )
  }

  return (
    <section className={summary ? 'page-hero' : 'page-hero is-compact'}>
      <div>
        <span className="hero-kicker">
          <ClipboardCheckIcon size={14} />
          Approvals
        </span>
        {title}
        <p>{GENERAL_REQUEST_APPROVAL.heroDescription}</p>
      </div>
      {summary && <Stats {...summary} />}
    </section>
  )
}

type Summary = NonNullable<GeneralRequestPageHeadingProperties['summary']>

function summarize(requests: GeneralRequest[]) {
  const waiting = requests.filter((request) => request.canDecide)
  const neededSoonCount = waiting.filter((request) => getNeededDateUrgency(request) !== null).length
  // Yang paling lama menunggu: perubahan terakhirnya paling awal (diisi NDS saat request diajukan).
  const longestWaiting = waiting.reduce<GeneralRequest | undefined>(
    (oldest, request) => (!oldest || (request.updatedAt ?? '') < (oldest.updatedAt ?? '') ? request : oldest),
    undefined,
  )
  const longestWaitIsOverdue =
    longestWaiting !== undefined && getWaitingSeverity(longestWaiting.updatedAt) === 'overdue'
  return { waiting, neededSoonCount, longestWaiting, longestWaitIsOverdue }
}

/** HP: angka ringkasan sebagai pil kecil dalam satu baris. */
function StatChips({ requests, hasLoadedOnce }: Summary) {
  const { waiting, neededSoonCount, longestWaiting, longestWaitIsOverdue } = summarize(requests)
  if (!hasLoadedOnce) return null

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{waiting.length}</b> waiting
      </span>
      {neededSoonCount > 0 && (
        <span className="hero-chip is-alert">
          <b>{neededSoonCount}</b> needed soon
        </span>
      )}
      {longestWaiting && (
        <span className={longestWaitIsOverdue ? 'hero-chip is-alert' : 'hero-chip'}>
          Oldest <b>{formatWaitingTime(longestWaiting.updatedAt)}</b>
        </span>
      )}
    </div>
  )
}

/** Tablet dan PC: tiga kotak angka di banner. */
function Stats({ requests, hasLoadedOnce }: Summary) {
  const { waiting, neededSoonCount, longestWaiting, longestWaitIsOverdue } = summarize(requests)

  return (
    <div className="hero-stats">
      <HeroStat
        icon={<ClipboardCheckIcon size={15} />}
        label="Waiting for you"
        value={hasLoadedOnce ? waiting.length : '–'}
        note={waiting.length === 1 ? 'Request' : 'Requests'}
      />
      <HeroStat
        icon={<AlertTriangleIcon size={15} />}
        label="Needed soon"
        value={hasLoadedOnce ? neededSoonCount : '–'}
        note="Overdue or needed within 3 days"
        isAlert={neededSoonCount > 0}
      />
      <HeroStat
        icon={<ClockIcon size={15} />}
        label="Oldest request"
        value={longestWaiting ? formatWaitingTime(longestWaiting.updatedAt) : '–'}
        note={longestWaiting?.number ?? 'Nothing is waiting'}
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
