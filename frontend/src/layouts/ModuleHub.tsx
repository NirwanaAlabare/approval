import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'

import ndsMark from '@/assets/nds-mark.png'
import { SearchIcon } from '@/components/icons'
import { countLateAndNewLists, usePaymentVoucherListsWaitingForApproval } from '@/features/approval'
import { useAuthentication } from '@/features/auth'
import { getInitialsOfName } from '@/lib/getInitialsOfName'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import { MODULE_GROUPS, type ModuleGroup } from './moduleGroups'

interface ModuleCounts {
  waiting: number
  late: number
  newToday: number
}

/**
 * Halaman "Modules" (halaman awal setelah login, di semua ukuran layar): pencarian modul dan satu kartu
 * per grup modul, berisi jumlah dokumen yang menunggu, yang terlambat, dan yang baru masuk hari ini.
 * Grup yang menunya tidak dimiliki pengguna tidak ditampilkan.
 * Di tablet dan PC ada banner sapaan di atasnya; di HP langsung judul "Modules" seperti prototipe "Approval HP".
 */
export function ModuleHub() {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const paymentVoucherListQueue = usePaymentVoucherListsWaitingForApproval()
  const [searchText, setSearchText] = useState('')

  /** Angka satu grup. null = masih dimuat; grup tanpa akses tidak ditampilkan. */
  function countsFor(group: ModuleGroup): ModuleCounts | null {
    const usesApprovalQueue = group.sections.some((section) => section.badge === 'waiting-approvals')
    if (!usesApprovalQueue || !paymentVoucherListQueue.hasLoadedOnce) return null

    const { lateCount, newTodayCount } = countLateAndNewLists(paymentVoucherListQueue.paymentVoucherLists)
    return { waiting: paymentVoucherListQueue.paymentVoucherLists.length, late: lateCount, newToday: newTodayCount }
  }

  const accessibleGroups = MODULE_GROUPS.filter(
    (group) =>
      !(group.sections.some((section) => section.badge === 'waiting-approvals') && paymentVoucherListQueue.userHasNoAccess),
  )
  const searchWords = searchText.trim().toLowerCase()
  const visibleGroups = accessibleGroups.filter((group) =>
    [group.name, group.searchWords, ...group.sections.map((section) => section.label)]
      .join(' ')
      .toLowerCase()
      .includes(searchWords),
  )

  // Di tablet dan PC judul utama ada di banner sapaan, jadi "Modules" menjadi subjudul.
  const ModulesTitle = isPhoneScreen ? 'h1' : 'h2'

  return (
    <section className="module-hub" aria-labelledby="module-hub-title">
      {!isPhoneScreen && <GreetingBanner />}

      <ModulesTitle id="module-hub-title" className="module-hub-title">
        Modules
      </ModulesTitle>

      <label className="search-box module-hub-search">
        <SearchIcon size={20} />
        <input
          type="search"
          placeholder="Search module, e.g. PVL"
          aria-label="Search module"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
      </label>

      {accessibleGroups.length === 0 ? (
        <p className="module-hub-empty">
          <b>No modules yet</b>
          Ask an admin to give your NDS account access to an approval menu.
        </p>
      ) : visibleGroups.length === 0 ? (
        <p className="module-hub-empty">
          <b>No module found</b>
          Nothing matches “{searchText.trim()}”.
        </p>
      ) : (
        <div className="module-grid">
          {visibleGroups.map((group) => (
            <ModuleCard key={group.id} group={group} counts={countsFor(group)} />
          ))}
        </div>
      )}
    </section>
  )
}

/** Banner navy di atas halaman Modules (tablet, PC): tanggal hari ini dan sapaan untuk pengguna. */
function GreetingBanner() {
  const { loggedInUser, isAdmin } = useAuthentication()
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <section className="page-hero is-compact">
      <div className="greeting">
        <span className="avatar">{getInitialsOfName(loggedInUser?.name ?? '') || '?'}</span>
        <div>
          <span className="hero-kicker">{today}</span>
          <h1>Hello, {loggedInUser?.name}</h1>
          <p>
            Welcome to Nirwana Digital Solution. Pick a module below to review what is waiting for you.
            {isAdmin && <span className="pill pill-glass">Admin</span>}
          </p>
        </div>
      </div>
    </section>
  )
}

/** Satu kartu grup modul. Kartu membuka menu pertama di grup itu. */
function ModuleCard({ group, counts }: { group: ModuleGroup; counts: ModuleCounts | null }) {
  const { icon: GroupIcon } = group
  const sectionCount = group.sections.length
  const cardColors = { '--module-color': group.color, '--module-tint': group.tint } as CSSProperties

  return (
    <Link to={group.sections[0].path} className="module-card" style={cardColors}>
      <img className="module-card-watermark" src={ndsMark} alt="" />
      <span className="module-card-icon">
        <GroupIcon size={22} />
      </span>

      <span className="module-card-badges">
        {counts && counts.late > 0 && <span className="module-card-late">{counts.late} late</span>}
        {counts && counts.newToday > 0 && (
          <span className="module-card-new">
            <i />
            {counts.newToday} new
          </span>
        )}
      </span>

      <b className="module-card-name">{group.name}</b>
      <span className="module-card-sections">
        {sectionCount} {sectionCount === 1 ? 'section' : 'sections'}
      </span>
      <span className="module-card-waiting">
        <b>{counts ? counts.waiting : '–'}</b> waiting
      </span>
    </Link>
  )
}
