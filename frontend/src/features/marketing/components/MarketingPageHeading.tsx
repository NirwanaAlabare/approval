import type { ReactNode } from 'react'

import { ClipboardCheckIcon, ClockIcon, UndoIcon } from '@/components/icons'
import { formatWaitingTime, getWaitingSeverity } from '@/features/approval'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import type { MarketingApprovalDefinition } from '../marketingApprovals'
import type { MarketingDocumentPage } from '../types'

interface MarketingPageHeadingProperties {
  approval: MarketingApprovalDefinition
  /** Angka di banner (tanpa pencarian). Tanpa ini banner hanya berisi judul (misalnya saat belum punya akses). */
  documentPage?: MarketingDocumentPage | null
}

/**
 * Judul halaman Costing / BOM dalam banner navy, sama dengan antrean Finance. Di HP banner kecil dengan angka ringkas;
 * di tablet dan PC banner besar dengan keterangan dan tiga kotak angka: menunggu approval, dikembalikan ke staf,
 * dan yang paling lama menunggu.
 */
export function MarketingPageHeading({ approval, documentPage }: MarketingPageHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const title = <h1 id="queue-page-title">{approval.title}</h1>

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone">
        {title}
        {documentPage && <StatChips documentPage={documentPage} />}
      </section>
    )
  }

  return (
    <section className={documentPage === undefined ? 'page-hero is-compact' : 'page-hero'}>
      <div>
        <span className="hero-kicker">
          <ClipboardCheckIcon size={14} />
          Approvals
        </span>
        {title}
        <p>{approval.heroDescription}</p>
      </div>
      {documentPage !== undefined && <Stats approval={approval} documentPage={documentPage} />}
    </section>
  )
}

/** HP: angka ringkasan sebagai pil kecil dalam satu baris. */
function StatChips({ documentPage }: { documentPage: MarketingDocumentPage }) {
  const { statusTotals, oldestAwaiting } = documentPage
  const oldestIsLate = oldestAwaiting !== null && getWaitingSeverity(oldestAwaiting.waitingSince) === 'overdue'

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{statusTotals.awaiting}</b> awaiting
      </span>
      <span className="hero-chip">
        <b>{statusTotals.return}</b> returned
      </span>
      {oldestAwaiting && (
        <span className={oldestIsLate ? 'hero-chip is-alert' : 'hero-chip'}>
          Oldest <b>{formatWaitingTime(oldestAwaiting.waitingSince)}</b>
        </span>
      )}
    </div>
  )
}

/** Tablet dan PC: tiga kotak angka di banner. */
function Stats({
  approval,
  documentPage,
}: {
  approval: MarketingApprovalDefinition
  documentPage: MarketingDocumentPage | null
}) {
  const oldestAwaiting = documentPage?.oldestAwaiting ?? null
  const oldestIsLate = oldestAwaiting !== null && getWaitingSeverity(oldestAwaiting.waitingSince) === 'overdue'
  const awaitingCount = documentPage?.statusTotals.awaiting ?? 0
  const returnedCount = documentPage?.statusTotals.return ?? 0

  return (
    <div className="hero-stats">
      <HeroStat
        icon={<ClipboardCheckIcon size={15} />}
        label="Awaiting approval"
        value={documentPage ? awaitingCount : '–'}
        note={awaitingCount === 1 ? approval.documentName : `${approval.documentName}s`}
      />
      <HeroStat
        icon={<UndoIcon size={15} />}
        label="Returned to staff"
        value={documentPage ? returnedCount : '–'}
        note="Waiting for the staff to fix"
      />
      <HeroStat
        icon={<ClockIcon size={15} />}
        label="Oldest request"
        value={oldestAwaiting ? formatWaitingTime(oldestAwaiting.waitingSince) : '–'}
        note={oldestAwaiting?.number ?? 'Queue is empty'}
        isAlert={oldestIsLate}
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
