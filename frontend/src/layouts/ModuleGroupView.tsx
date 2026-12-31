import { useState, type CSSProperties, type ReactNode } from 'react'

import { BackLink } from '@/components/BackLink'
import { AlertTriangleIcon, ClipboardCheckIcon, ClockIcon, DashboardIcon, ShieldIcon } from '@/components/icons'
import { useMyMenus } from '@/features/access'
import { useRefreshableApprovalOverview } from '@/features/approval'
import { useAuthentication } from '@/features/auth'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

import { ModulePagePullToRefresh } from './ModulePagePullToRefresh'
import { ModuleSearchBox } from './ModuleSearchBox'
import { ModuleTile } from './ModuleTile'
import {
  countWaitingDocuments,
  hasApprovalSections,
  sectionMatchesSearchText,
  withAccessibleSections,
  type ModuleCounts,
  type ModuleGroup,
  useGaCounts,
} from './moduleGroups' 

const PAGE_TITLE_ID = 'module-group-title'

/**
 * Halaman satu grup modul (misalnya Finance): banner grup dengan angka gabungannya, pencarian menu, lalu satu
 * kotak per menu (PV List, Payment List, ...) berisi jumlah yang menunggu, yang terlambat, dan yang baru masuk
 * hari ini. Menu yang tidak boleh dibuka pengguna tidak ditampilkan. Grup tanpa antrean (Settings) tanpa angka.
 */
export function ModuleGroupView({ group }: { group: ModuleGroup }) {
  const { approvalOverview, isRefreshing, refresh } = useRefreshableApprovalOverview()
  const { loggedInUser } = useAuthentication()
  const myMenus = useMyMenus(loggedInUser?.id)
  const [searchText, setSearchText] = useState('')
  const { sections } = withAccessibleSections(group, approvalOverview, myMenus)
  const showsCounts = hasApprovalSections(group.sections)
  // Menu bukan antrean baru diketahui setelah menu pengguna dimuat: jangan sempat tampil "belum punya akses".
  const isWaitingForMenus = group.sections.some((section) => section.menu) && myMenus === null
  const visibleSections = sections.filter((section) => sectionMatchesSearchText(section, searchText))
  const groupCounts = countWaitingDocuments(sections, approvalOverview)
  const groupColors = { '--module-color': group.color, '--module-tint': group.tint, '--module-watermark': group.watermark ? `url("${group.watermark}")` : 'none',} as CSSProperties
  const gaCounts = useGaCounts()

  return (
    <section  className={group.watermark ? 'module-group has-watermark' : 'module-group'} style={groupColors} aria-labelledby={PAGE_TITLE_ID}>
      <ModulePagePullToRefresh hasLoadedOnce={approvalOverview !== null} isRefreshing={isRefreshing} onRefresh={refresh} />
      <BackLink to="/" />

      <ModuleGroupHeading
        group={group}
        sectionCount={sections.length}
        counts={groupCounts}
        showsCounts={showsCounts}
      />

      {isWaitingForMenus ? null : sections.length === 0 ? (
        <div className="queue-empty">
          <span className="queue-empty-icon is-danger">
            <ShieldIcon size={22} />
          </span>
          <b>You don't have access to any {group.name} menu yet</b>
          Ask an admin to turn on the {group.name} menus you need in User Role.
        </div>
      ) : (
        <>
          <ModuleSearchBox
            backPath="/"
            value={searchText}
            onChange={setSearchText}
            placeholder={`Search ${group.name} menu, e.g. ${group.searchExample}`}
            ariaLabel={`Search ${group.name} menu`}
          />

          <h2 className="module-subheader">
            {showsCounts ? 'Approvals' : 'Menus'}
            {visibleSections.length > 0 && (
              <span>{visibleSections.length === 1 ? '1 menu' : `${visibleSections.length} menus`}</span>
            )}
          </h2>

          {visibleSections.length === 0 ? (
            <p className="module-empty">
              <b>No menu found</b>
              Nothing matches “{searchText.trim()}”.
            </p>
          ) : (
            <div className="module-grid is-sections">
              {visibleSections.map((section, index) => (
                <ModuleTile
                  key={section.path}
                  to={section.path}
                  icon={section.icon}
                  color={group.color}
                  tint={group.tint}
                  title={section.title}
                  tag={section.tag}
                  watermark={group.watermark}
                  subtitle={section.description}
                  counts={
                    section.path === '/ga'
                      ? gaCounts
                      : showsCounts
                        ? countWaitingDocuments([section], approvalOverview)
                        : undefined
                  }
                  index={index}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

interface ModuleGroupHeadingProperties {
  group: ModuleGroup
  sectionCount: number
  /** null = angka masih dimuat. */
  counts: ModuleCounts | null
  /** false = grup tanpa antrean (Settings): banner tanpa angka. */
  showsCounts: boolean
}

/**
 * Banner navy grup. Di HP kecil: ikon grup, nama, dan angka ringkas sebagai pil; di tablet dan PC
 * banner besar dengan keterangan grup dan tiga kotak angka.
 */
function ModuleGroupHeading({ group, sectionCount, counts, showsCounts }: ModuleGroupHeadingProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const { icon: GroupIcon } = group

  if (isPhoneScreen) {
    return (
      <section className="page-hero is-phone module-group-hero">
        <span className="module-group-hero-icon">
          <GroupIcon size={20} />
        </span>
        <div>
          <h1 id={PAGE_TITLE_ID}>{group.name}</h1>
          {showsCounts && counts && (
            <div className="hero-chips">
              <span className="hero-chip">
                <b>{counts.waiting}</b> waiting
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
          )}
        </div>
      </section>
    )
  }

  return (
    <section className={showsCounts ? 'page-hero module-group-hero' : 'page-hero is-compact module-group-hero'}>
      <div>
        <span className="hero-kicker">
          <DashboardIcon size={14} />
          Modules
        </span>
        <h1 id={PAGE_TITLE_ID}>
          <span className="module-group-hero-icon">
            <GroupIcon size={24} />
          </span>
          {group.name}
        </h1>
        <p>{group.description}</p>
      </div>
      {showsCounts && (
        <div className="hero-stats">
          <GroupStat
            icon={<ClipboardCheckIcon size={15} />}
            label="Awaiting approval"
            value={counts ? counts.waiting : '–'}
            note={`Across ${sectionCount === 1 ? '1 menu' : `${sectionCount} menus`}`}
          />
          <GroupStat
            icon={<AlertTriangleIcon size={15} />}
            label="Late"
            value={counts ? counts.late : '–'}
            note="Waiting too long"
            isAlert={(counts?.late ?? 0) > 0}
          />
          <GroupStat
            icon={<ClockIcon size={15} />}
            label="New today"
            value={counts ? counts.newToday : '–'}
            note="Arrived today"
          />
        </div>
      )}
    </section>
  )
}

/** Satu angka ringkasan di banner grup (tablet, PC). */
function GroupStat({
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
