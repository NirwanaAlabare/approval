import type { ReactNode } from 'react'

import { AlertTriangleIcon, ClipboardCheckIcon, ClockIcon } from '@/components/icons'
import { formatWaitingTime, getWaitingSeverity } from '@/features/approval'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import type { PoGeneralApprovalDefinition } from '../poGeneral'
import type { PoGeneral } from '../types'

interface PoGeneralPageHeadingProperties {
  approval: PoGeneralApprovalDefinition
  /** Data untuk angka di banner. Tanpa ini banner hanya berisi judul (misalnya saat belum punya akses). */
  summary?: {
    waiting: PoGeneral[]
    hasLoadedOnce: boolean
  }
}

/**
 * Judul halaman PO General Manager / Director dalam banner navy, sama dengan antrean lain. Di HP banner kecil dengan
 * angka ringkas; di tablet dan PC banner besar dengan keterangan dan tiga kotak angka: PO yang menunggu, yang sudah
 * terlalu lama menunggu, dan yang paling lama menunggu.
 */
export function PoGeneralPageHeading({ approval, summary }: PoGeneralPageHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const title = <h1 id="queue-page-title">{approval.title}</h1>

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
        <p>{approval.heroDescription}</p>
      </div>
      {summary && <Stats {...summary} />}
    </section>
  )
}

type Summary = NonNullable<PoGeneralPageHeadingProperties['summary']>

function summarize(waiting: PoGeneral[]) {
  const lateCount = waiting.filter((po) => getWaitingSeverity(po.updatedAt) === 'overdue').length
  // Yang paling lama menunggu: perubahan terakhirnya paling awal (diajukan, atau di-approve Manager).
  const longestWaiting = waiting.reduce<PoGeneral | undefined>(
    (oldest, po) => (!oldest || (po.updatedAt ?? '') < (oldest.updatedAt ?? '') ? po : oldest),
    undefined,
  )
  return { lateCount, longestWaiting }
}

/** HP: angka ringkasan sebagai pil kecil dalam satu baris. */
function StatChips({ waiting, hasLoadedOnce }: Summary) {
  const { lateCount, longestWaiting } = summarize(waiting)
  if (!hasLoadedOnce) return null

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{waiting.length}</b> waiting
      </span>
      {lateCount > 0 && (
        <span className="hero-chip is-alert">
          <b>{lateCount}</b> late
        </span>
      )}
      {longestWaiting && (
        <span className={lateCount > 0 ? 'hero-chip is-alert' : 'hero-chip'}>
          Oldest <b>{formatWaitingTime(longestWaiting.updatedAt)}</b>
        </span>
      )}
    </div>
  )
}

/** Tablet dan PC: tiga kotak angka di banner. */
function Stats({ waiting, hasLoadedOnce }: Summary) {
  const { lateCount, longestWaiting } = summarize(waiting)

  return (
    <div className="hero-stats">
      <HeroStat
        icon={<ClipboardCheckIcon size={15} />}
        label="Waiting for you"
        value={hasLoadedOnce ? waiting.length : '–'}
        note={waiting.length === 1 ? 'PO' : 'POs'}
      />
      <HeroStat
        icon={<AlertTriangleIcon size={15} />}
        label="Late"
        value={hasLoadedOnce ? lateCount : '–'}
        note="Waiting too long"
        isAlert={lateCount > 0}
      />
      <HeroStat
        icon={<ClockIcon size={15} />}
        label="Oldest PO"
        value={longestWaiting ? formatWaitingTime(longestWaiting.updatedAt) : '–'}
        note={longestWaiting?.number ?? 'Nothing is waiting'}
        isAlert={longestWaiting !== undefined && getWaitingSeverity(longestWaiting.updatedAt) === 'overdue'}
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
