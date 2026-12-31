import { useState } from 'react'

import { useMyMenus } from '@/features/access'
import { useRefreshableApprovalOverview } from '@/features/approval'
import { useAuthentication } from '@/features/auth'
import { getInitialsOfName } from '@/lib/getInitialsOfName'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import { ModulePagePullToRefresh } from './ModulePagePullToRefresh'
import { ModuleSearchBox } from './ModuleSearchBox'
import { ModuleTile } from './ModuleTile'
import {
  MODULE_GROUPS,
  useGaCounts,
  countWaitingDocuments,
  hasApprovalSections,
  matchesSearchText,
  moduleGroupPath,
  withAccessibleSections,
  type ModuleCounts,
} from './moduleGroups'

/**
 * Halaman "Modules" (halaman awal setelah login, di semua ukuran layar): sapaan untuk pengguna dengan jumlah
 * dokumen yang menunggu, pencarian modul, lalu satu kartu per grup modul.
 * Menu yang tidak boleh dibuka pengguna tidak dihitung; grup yang tidak punya menu tersisa tidak ditampilkan.
 * Kartu grup dengan beberapa menu membuka halaman grupnya (kotak-kotak menu); grup dengan satu menu
 * langsung membuka menu itu.
 */
export function ModuleHub() {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const { approvalOverview, isRefreshing, refresh } = useRefreshableApprovalOverview()
  const { loggedInUser } = useAuthentication()
  const myMenus = useMyMenus(loggedInUser?.id)
  const [searchText, setSearchText] = useState('')

  const accessibleGroups = MODULE_GROUPS.map((group) =>
    withAccessibleSections(group, approvalOverview, myMenus),
  ).filter((group) => group.sections.length > 0)
  const visibleGroups = accessibleGroups.filter((group) =>
    matchesSearchText([group.name, group.searchWords, ...group.sections.map((section) => section.label)], searchText),
  )
  const gaCounts = useGaCounts()

  return (
    <section className="module-hub" aria-labelledby="module-hub-title">
      <ModulePagePullToRefresh hasLoadedOnce={approvalOverview !== null} isRefreshing={isRefreshing} onRefresh={refresh} />
      <GreetingBanner
        isPhoneScreen={isPhoneScreen}
        isLoading={approvalOverview === null}
        counts={countWaitingDocuments(
          accessibleGroups.flatMap((group) => group.sections),
          approvalOverview,
        )}
      />

      <ModuleSearchBox
        value={searchText}
        onChange={setSearchText}
        placeholder="Search module or menu, e.g. PVL"
        ariaLabel="Search module"
      />

      <h2 id="module-hub-title" className="module-subheader">
        Modules
        {visibleGroups.length > 0 && (
          <span>{visibleGroups.length === 1 ? '1 module' : `${visibleGroups.length} modules`}</span>
        )}
      </h2>

      {accessibleGroups.length === 0 && myMenus === null ? null : accessibleGroups.length === 0 ? (
        <p className="module-empty">
          <b>No modules yet</b>
          Ask an admin to turn on your menus in User Role.
        </p>
      ) : visibleGroups.length === 0 ? (
        <p className="module-empty">
          <b>No module found</b>
          Nothing matches “{searchText.trim()}”.
        </p>
      ) : (
        <div className="module-grid">
          {visibleGroups.map((group, index) => {
            const sectionCount = group.sections.length
            return (
              <ModuleTile
                key={group.id}
                to={sectionCount > 1 ? moduleGroupPath(group) : group.sections[0].path}
                icon={group.icon}
                color={group.color}
                tint={group.tint}
                title={group.name}
                watermark={group.watermark}
                subtitle={sectionCount === 1 ? '1 menu' : `${sectionCount} menus`}
                counts={
                    group.id === 'ga-asset'
                      ? gaCounts
                      : hasApprovalSections(group.sections)
                        ? countWaitingDocuments(group.sections, approvalOverview)
                        : undefined
                  }
                index={index}
              />
            )
          })}
        </div>
      )}
    </section>
  )
}

interface GreetingBannerProperties {
  isPhoneScreen: boolean
  /** Ringkasan approval belum dimuat: angka ditampilkan "–" supaya tinggi banner tidak berubah. */
  isLoading: boolean
  /** Angka semua modul; null = belum dimuat, atau tidak ada menu approval sama sekali. */
  counts: ModuleCounts | null
}

/**
 * Banner navy sapaan di atas halaman Modules: "Hello, <nama>" dan jumlah dokumen yang menunggu.
 * Di HP kecil seperti aplikasi Android: kotak tanggal di kiri, nama depan, dan angka sebagai pil.
 * Di tablet dan PC lebih besar: avatar, tanggal lengkap, nama lengkap, dan kalimat sambutan.
 */
function GreetingBanner({ isPhoneScreen, isLoading, counts }: GreetingBannerProperties) {
  const { loggedInUser, isAdmin } = useAuthentication()
  const fullName = loggedInUser?.name ?? ''
  const today = new Date()

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone module-hub-greeting">
        <span className="module-hub-date">
          <b>{today.getDate()}</b>
          {today.toLocaleDateString('en-GB', { month: 'short' })}
        </span>
        <div>
          <span className="module-hub-weekday">{today.toLocaleDateString('en-GB', { weekday: 'long' })}</span>
          <h1>Hello, {fullName.split(' ')[0]}</h1>
          <WaitingChips isLoading={isLoading} counts={counts} />
        </div>
      </section>
    )
  }

  return (
    <section className="page-hero is-compact module-hub-greeting">
      <div className="greeting">
        <span className="avatar">{getInitialsOfName(fullName) || '?'}</span>
        <div>
          <span className="hero-kicker">
            {today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
          <h1>Hello, {fullName}</h1>
          <p>
            Welcome to Nirwana Digital Solution. Pick a module below to review what is waiting for you.
            {isAdmin && <span className="pill pill-glass">Admin</span>}
          </p>
          <WaitingChips isLoading={isLoading} counts={counts} />
        </div>
      </div>
    </section>
  )
}

/** Pil angka di banner sapaan: yang menunggu, yang terlambat, yang baru hari ini; atau "All caught up". */
function WaitingChips({ isLoading, counts }: Omit<GreetingBannerProperties, 'isPhoneScreen'>) {
  if (isLoading) {
    return (
      <div className="hero-chips">
        <span className="hero-chip">
          <b>–</b> waiting for you
        </span>
      </div>
    )
  }
  if (!counts) return null

  if (counts.waiting === 0) {
    return (
      <div className="hero-chips">
        <span className="hero-chip is-done">All caught up</span>
      </div>
    )
  }

  return (
    <div className="hero-chips">
      <span className="hero-chip">
        <b>{counts.waiting}</b> waiting for you
      </span>
      {counts.late > 0 && (
        <span className="hero-chip is-alert">
          <b>{counts.late}</b> late
        </span>
      )}
      {counts.newToday > 0 && (
        <span className="hero-chip">
          <b>{counts.newToday}</b> new today
        </span>
      )}
    </div>
  )
}
