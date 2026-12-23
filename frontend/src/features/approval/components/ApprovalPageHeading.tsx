import type { ReactNode } from 'react'

import { ClipboardCheckIcon, ClockIcon, FileStackIcon } from '@/components/icons'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import { formatWaitingTime, getWaitingSeverity } from '../formatters'
import type { PaymentVoucherList } from '../types'

const PAGE_TITLE = 'Payment Voucher List'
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
 * Judul halaman Payment Voucher List dalam banner navy. Di HP banner kecil: judul dan satu baris angka ringkas;
 * di tablet dan PC banner besar dengan keterangan dan tiga kotak angka ringkasan antrean.
 */
export function ApprovalPageHeading({ queueSummary }: ApprovalPageHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone">
        <h1 id={PAGE_TITLE_ID}>{PAGE_TITLE}</h1>
        {queueSummary && <QueueStatChips {...queueSummary} />}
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
        <h1 id={PAGE_TITLE_ID}>{PAGE_TITLE}</h1>
        <p>
          Draft PVLs waiting for your approval. Open a card to review its payment vouchers, or tick several PVLs to
          approve them in one go.
        </p>
      </div>
      {queueSummary && <QueueStats {...queueSummary} />}
    </section>
  )
}

type QueueSummary = NonNullable<ApprovalPageHeadingProperties['queueSummary']>

/** Angka ringkasan antrean: jumlah PVL, jumlah Payment Voucher di dalamnya, dan PVL yang paling lama menunggu. */
function summarizeQueue(paymentVoucherLists: PaymentVoucherList[]) {
  const totalPaymentVouchers = paymentVoucherLists.reduce((sum, list) => sum + list.paymentVoucherCount, 0)
  const oldestPaymentVoucherList = paymentVoucherLists.at(0) // backend mengurutkan dari yang paling lama dibuat
  const oldestIsOverdue =
    oldestPaymentVoucherList !== undefined && getWaitingSeverity(oldestPaymentVoucherList.createdAt) === 'overdue'
  return { totalPaymentVouchers, oldestPaymentVoucherList, oldestIsOverdue }
}

/** HP: angka ringkasan sebagai pil kecil dalam satu baris. */
function QueueStatChips({ paymentVoucherLists, hasLoadedOnce }: QueueSummary) {
  const { totalPaymentVouchers, oldestPaymentVoucherList, oldestIsOverdue } = summarizeQueue(paymentVoucherLists)
  if (!hasLoadedOnce) return null

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{paymentVoucherLists.length}</b> {paymentVoucherLists.length === 1 ? 'PVL' : 'PVLs'}
      </span>
      <span className="hero-chip">
        <b>{totalPaymentVouchers}</b> {totalPaymentVouchers === 1 ? 'voucher' : 'vouchers'}
      </span>
      {oldestPaymentVoucherList && (
        <span className={oldestIsOverdue ? 'hero-chip is-alert' : 'hero-chip'}>
          Oldest <b>{formatWaitingTime(oldestPaymentVoucherList.createdAt)}</b>
        </span>
      )}
    </div>
  )
}

/** Tablet dan PC: tiga kotak angka di banner. */
function QueueStats({ paymentVoucherLists, hasLoadedOnce }: QueueSummary) {
  const { totalPaymentVouchers, oldestPaymentVoucherList, oldestIsOverdue } = summarizeQueue(paymentVoucherLists)

  return (
    <div className="hero-stats">
      <HeroStat
        icon={<ClipboardCheckIcon size={15} />}
        label="Awaiting approval"
        value={hasLoadedOnce ? paymentVoucherLists.length : '–'}
        note={paymentVoucherLists.length === 1 ? 'Payment Voucher List' : 'Payment Voucher Lists'}
      />
      <HeroStat
        icon={<FileStackIcon size={15} />}
        label="Payment vouchers"
        value={hasLoadedOnce ? totalPaymentVouchers : '–'}
        note="Across all Draft PVLs"
      />
      <HeroStat
        icon={<ClockIcon size={15} />}
        label="Oldest request"
        value={oldestPaymentVoucherList ? formatWaitingTime(oldestPaymentVoucherList.createdAt) : '–'}
        note={oldestPaymentVoucherList?.plNumber ?? 'Queue is empty'}
        isAlert={oldestIsOverdue}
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
