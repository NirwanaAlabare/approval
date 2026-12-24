import type { ReactNode } from 'react'

import { ClipboardCheckIcon, ClockIcon, FileStackIcon } from '@/components/icons'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import { useApprovalQueueDefinition, type ApprovalQueueDefinition } from '../approvalQueues'
import { formatWaitingTime, getWaitingSeverity } from '../formatters'
import type { PaymentVoucherList } from '../types'

/** Dipakai aria-labelledby di daftar antrean. */
const PAGE_TITLE_ID = 'queue-page-title'

interface ApprovalPageHeadingProperties {
  /** Data antrean untuk angka di banner. Tanpa ini banner hanya berisi judul (misalnya saat belum punya akses). */
  queueSummary?: {
    paymentVoucherLists: PaymentVoucherList[]
    hasLoadedOnce: boolean
  }
}

/**
 * Judul halaman antrean dalam banner navy (judul dan tahap approval dari definisi antrean).
 * Di HP banner kecil: judul dan satu baris angka ringkas; di tablet dan PC banner besar dengan keterangan
 * dan tiga kotak angka ringkasan antrean.
 */
export function ApprovalPageHeading({ queueSummary }: ApprovalPageHeadingProperties) {
  const queue = useApprovalQueueDefinition()
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)

  const title = (
    <h1 id={PAGE_TITLE_ID}>
      {queue.title}
      {queue.stageLabel && (
        <>
          {' '}
          <span className="hero-stage">{queue.stageLabel}</span>
        </>
      )}
    </h1>
  )

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone">
        {title}
        {queueSummary && <QueueStatChips queue={queue} {...queueSummary} />}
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
        <p>{queue.heroDescription}</p>
      </div>
      {queueSummary && <QueueStats queue={queue} {...queueSummary} />}
    </section>
  )
}

type QueueSummary = NonNullable<ApprovalPageHeadingProperties['queueSummary']> & { queue: ApprovalQueueDefinition }

/** Angka ringkasan antrean: jumlah dokumen, jumlah Payment Voucher di dalamnya, dan yang paling lama menunggu. */
function summarizeQueue(paymentVoucherLists: PaymentVoucherList[]) {
  const totalPaymentVouchers = paymentVoucherLists.reduce((sum, list) => sum + list.paymentVoucherCount, 0)
  const longestWaitingList = paymentVoucherLists.at(0) // backend mengurutkan dari yang paling lama menunggu
  const longestWaitIsOverdue =
    longestWaitingList !== undefined && getWaitingSeverity(longestWaitingList.waitingSince) === 'overdue'
  return { totalPaymentVouchers, longestWaitingList, longestWaitIsOverdue }
}

/** HP: angka ringkasan sebagai pil kecil dalam satu baris. */
function QueueStatChips({ queue, paymentVoucherLists, hasLoadedOnce }: QueueSummary) {
  const { totalPaymentVouchers, longestWaitingList, longestWaitIsOverdue } = summarizeQueue(paymentVoucherLists)
  if (!hasLoadedOnce) return null

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{paymentVoucherLists.length}</b> {paymentVoucherLists.length === 1 ? queue.shortName : `${queue.shortName}s`}
      </span>
      <span className="hero-chip">
        <b>{totalPaymentVouchers}</b> {totalPaymentVouchers === 1 ? 'voucher' : 'vouchers'}
      </span>
      {longestWaitingList && (
        <span className={longestWaitIsOverdue ? 'hero-chip is-alert' : 'hero-chip'}>
          Oldest <b>{formatWaitingTime(longestWaitingList.waitingSince)}</b>
        </span>
      )}
    </div>
  )
}

/** Tablet dan PC: tiga kotak angka di banner. */
function QueueStats({ queue, paymentVoucherLists, hasLoadedOnce }: QueueSummary) {
  const { totalPaymentVouchers, longestWaitingList, longestWaitIsOverdue } = summarizeQueue(paymentVoucherLists)

  return (
    <div className="hero-stats">
      <HeroStat
        icon={<ClipboardCheckIcon size={15} />}
        label="Awaiting approval"
        value={hasLoadedOnce ? paymentVoucherLists.length : '–'}
        note={paymentVoucherLists.length === 1 ? queue.documentName : `${queue.documentName}s`}
      />
      <HeroStat
        icon={<FileStackIcon size={15} />}
        label="Payment vouchers"
        value={hasLoadedOnce ? totalPaymentVouchers : '–'}
        note={`Across all waiting ${queue.shortName}s`}
      />
      <HeroStat
        icon={<ClockIcon size={15} />}
        label="Oldest request"
        value={longestWaitingList ? formatWaitingTime(longestWaitingList.waitingSince) : '–'}
        note={longestWaitingList?.plNumber ?? 'Queue is empty'}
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
