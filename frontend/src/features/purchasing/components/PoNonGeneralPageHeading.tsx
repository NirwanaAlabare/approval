import type { ReactNode } from 'react'

import { AlertTriangleIcon, ClipboardCheckIcon, ClockIcon } from '@/components/icons'
import { formatWaitingTime, getWaitingSeverity } from '@/features/approval'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import type { PoNonGeneralApprovalDefinition } from '../poNonGeneral'
import type { PoNonGeneral } from '../types'

interface PoNonGeneralPageHeadingProperties {
  approval: PoNonGeneralApprovalDefinition
  /**
   * Data untuk angka di banner: PO yang menunggu keputusan user ini (termasuk Request Unlock di Manager). Tanpa ini
   * banner hanya berisi judul (misalnya saat belum punya akses).
   */
  summary?: {
    waiting: PoNonGeneral[]
    hasLoadedOnce: boolean
  }
}

/**
 * Judul halaman PO Non General Manager / Director dalam banner navy, sama dengan antrean lain. Di HP banner kecil
 * dengan angka ringkas; di tablet dan PC banner besar dengan keterangan dan tiga kotak angka: PO yang menunggu, yang
 * sudah terlalu lama menunggu, dan yang paling lama menunggu.
 */
export function PoNonGeneralPageHeading({ approval, summary }: PoNonGeneralPageHeadingProperties) {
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

type Summary = NonNullable<PoNonGeneralPageHeadingProperties['summary']>

function summarize(waiting: PoNonGeneral[]) {
  const lateCount = waiting.filter((po) => getWaitingSeverity(po.waitingSince) === 'overdue').length
  const longestWaiting = waiting.reduce<PoNonGeneral | undefined>(
    (oldest, po) => (!oldest || (po.waitingSince ?? '') < (oldest.waitingSince ?? '') ? po : oldest),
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
          Oldest <b>{formatWaitingTime(longestWaiting.waitingSince)}</b>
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
        value={longestWaiting ? formatWaitingTime(longestWaiting.waitingSince) : '–'}
        note={longestWaiting?.number ?? 'Nothing is waiting'}
        isAlert={longestWaiting !== undefined && getWaitingSeverity(longestWaiting.waitingSince) === 'overdue'}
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
