import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { BackLink } from '@/components/BackLink'
import { ShieldIcon } from '@/components/icons'
import { PullToRefreshIndicator } from '@/components/PullToRefreshIndicator'
import { notifyApprovalQueueChanged, QueuePagination, QueueScrollFooter } from '@/features/approval'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { usePullToRefresh } from '@/lib/usePullToRefresh'

import { approvePoGenerals, returnPoGeneral } from '../api/poGeneralApi'
import { usePoGeneralApprovals } from '../hooks/usePoGeneralApprovals'
import {
  getPoGeneralTabs,
  getSearchableText,
  OPENED_PO_PARAMETER,
  type PoGeneralApprovalDefinition,
} from '../poGeneral'
import type { PoGeneral, PoGeneralAction, PoGeneralActionOutcome, PoGeneralTab } from '../types'
import { PoGeneralDecisionDialog } from './PoGeneralDecisionDialog'
import { PoGeneralDetail } from './PoGeneralDetail'
import { PoGeneralList, PoGeneralSelectionBar } from './PoGeneralList'
import { PoGeneralPageHeading } from './PoGeneralPageHeading'
import { PoGeneralResultNotice } from './PoGeneralResultNotice'

/** Sama dengan antrean lain: pilihan jumlah baris per halaman dan tempat menyimpannya. */
const PAGE_SIZE_OPTIONS = [5, 10, 25, 50] as const
const PAGE_SIZE_STORAGE_KEY = 'approval-queue-page-size'
/** Mulai lebar ini isi kartu PO berjajar dalam satu baris. */
const WIDE_SCREEN_QUERY = '(min-width: 760px)'
/** HP tanpa halaman: sekian PO dulu, lalu bertambah sebanyak ini setiap daftar digulung sampai bawah. */
const PHONE_LIST_BATCH_SIZE = 20

function readSavedPageSize(): number {
  const savedPageSize = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
  return PAGE_SIZE_OPTIONS.find((option) => option === savedPageSize) ?? PAGE_SIZE_OPTIONS[0]
}

interface PendingAction {
  action: PoGeneralAction
  ids: number[]
}

/**
 * Halaman Approval PO General - Manager atau - Director dengan tampilan dan perilaku antrean lain (tabel ringkas di
 * layar lebar, kartu di HP, panel detail, kotak konfirmasi, toast hasil), berisi data halaman approval NDS-nya: tab
 * Awaiting {tahap} (semua PO yang menunggu tahap ini) dan My approval history (PO yang pernah di-approve user ini di
 * tahap ini). Semua PO dimuat sekaligus; tab, pencarian dan halaman dikerjakan di browser (sama dengan NDS).
 * Pasang dengan `key={approval.id}` supaya pindah tahap mulai dari awal.
 */
export function PoGeneralBoard({ approval, backPath }: { approval: PoGeneralApprovalDefinition; backPath: string }) {
  const { data, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload } = usePoGeneralApprovals(approval)
  const tabs = getPoGeneralTabs(approval, data.historyLimit)

  const listElement = useRef<HTMLDivElement>(null)
  // Di HP memilih PO dengan tekan lama; di tablet dan PC dengan kotak centang.
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const isWideScreen = useMatchesMediaQuery(WIDE_SCREEN_QUERY)
  const [tab, setTab] = useState<PoGeneralTab>('waiting')
  const [searchText, setSearchText] = useState('')
  const [requestedPageNumber, setRequestedPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState(readSavedPageSize)
  const [phoneShownCount, setPhoneShownCount] = useState(PHONE_LIST_BATCH_SIZE)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [isRunningAction, setIsRunningAction] = useState(false)
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null)
  const [lastOutcome, setLastOutcome] = useState<PoGeneralActionOutcome | null>(null)

  // PO yang detailnya terbuka disimpan di alamat halaman (?po=...), supaya tombol Back menutup detail. PO yang
  // menunggu didahulukan (bisa diputuskan); kalau tidak ada, dari riwayat.
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const openedNumber = searchParams.get(OPENED_PO_PARAMETER)
  const openedPo = openedNumber
    ? (data.waiting.find((po) => po.number === openedNumber) ??
      data.history.find((po) => po.number === openedNumber) ??
      null)
    : null
  const detailWasOpenedFromQueue = (location.state as { openedFromQueue?: boolean } | null)?.openedFromQueue === true

  // Di HP detail menggantikan daftar: posisi gulir daftar disimpan saat detail dibuka dan dikembalikan saat ditutup.
  const detailIsShown = openedPo !== null
  const detailReplacesList = detailIsShown && isPhoneScreen
  const listScrollPosition = useRef(0)
  useLayoutEffect(() => {
    window.scrollTo(0, detailReplacesList ? 0 : listScrollPosition.current)
  }, [detailReplacesList])

  // PO yang cocok dengan pencarian per tab. Angka di tab mengikuti pencarian.
  const searchWords = searchText.trim().toLowerCase()
  const matchingPos = useMemo(() => {
    const matches = (po: PoGeneral) => !searchWords || getSearchableText(po).includes(searchWords)
    return { waiting: data.waiting.filter(matches), history: data.history.filter(matches) }
  }, [data, searchWords])
  const tabCounts = { waiting: matchingPos.waiting.length, history: matchingPos.history.length }
  const visiblePos = matchingPos[tab]
  const tabTotalCount = data[tab].length

  // Setelah daftar dimuat ulang, PO yang sudah tidak menunggu otomatis tidak dihitung sebagai pilihan.
  const waitingIds = new Set(data.waiting.map((po) => po.id))
  const selectedWaitingIds = selectedIds.filter((id) => waitingIds.has(id))
  const selectableIds = tab === 'waiting' ? visiblePos.map((po) => po.id) : []
  const allSelectableAreSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.includes(id))

  // Halaman dibatasi ke jumlah halaman yang ada, misalnya setelah PO di halaman terakhir di-approve.
  const pageCount = Math.max(1, Math.ceil(visiblePos.length / pageSize))
  const pageNumber = Math.min(requestedPageNumber, pageCount)
  const shownPos = isPhoneScreen
    ? visiblePos.slice(0, phoneShownCount)
    : visiblePos.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)

  function toggleSelection(id: number) {
    if (!waitingIds.has(id)) return
    setSelectedIds((previous) =>
      previous.includes(id) ? previous.filter((selected) => selected !== id) : [...previous, id],
    )
  }

  /** Tekan lama kartu: PO itu ikut dipilih (tidak dilepas kalau sudah terpilih). */
  function selectOne(id: number) {
    if (!waitingIds.has(id)) return
    setSelectedIds((previous) => (previous.includes(id) ? previous : [...previous, id]))
  }

  /** Memilih semua PO yang cocok dan menunggu, termasuk yang ada di halaman lain. */
  function selectAllMatching() {
    setSelectedIds((previous) => [...new Set([...previous, ...selectableIds])])
  }

  function resetListPosition() {
    setRequestedPageNumber(1)
    setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
  }

  function changeTab(newTab: PoGeneralTab) {
    // Sama dengan NDS: pindah tab melepas pilihan.
    setTab(newTab)
    setSelectedIds([])
    resetListPosition()
  }

  function changeSearchText(newSearchText: string) {
    setSearchText(newSearchText)
    resetListPosition()
  }

  const showMoreOnPhone = useCallback(() => setPhoneShownCount((count) => count + PHONE_LIST_BATCH_SIZE), [])

  function goToPage(newPageNumber: number) {
    setRequestedPageNumber(newPageNumber)

    // Tombol halaman ada di bawah daftar; kalau awal daftar sudah tergulung ke atas, gulung kembali.
    const listTop = listElement.current?.getBoundingClientRect().top
    const navbarHeight = document.querySelector('.navbar')?.getBoundingClientRect().height ?? 64
    if (listTop !== undefined && listTop < navbarHeight) {
      window.scrollBy({ top: listTop - navbarHeight - 16, behavior: 'smooth' })
    }
  }

  function changePageSize(newPageSize: number) {
    // Tetap di halaman yang memuat baris pertama yang sedang tampil.
    const firstRowIndex = (pageNumber - 1) * pageSize
    setPageSize(newPageSize)
    setRequestedPageNumber(Math.floor(firstRowIndex / newPageSize) + 1)
    localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(newPageSize))
  }

  function openDetail(po: PoGeneral) {
    listScrollPosition.current = window.scrollY
    setSearchParams({ [OPENED_PO_PARAMETER]: po.number }, { state: { openedFromQueue: true } })
  }

  const closeDetail = useCallback(() => {
    // Kalau detail dibuka dari daftar, kembali satu langkah (sama dengan tombol Back browser).
    // Kalau halaman dibuka langsung dengan ?po=..., parameternya saja yang dihapus.
    if (detailWasOpenedFromQueue) navigate(-1)
    else setSearchParams({}, { replace: true })
  }, [detailWasOpenedFromQueue, navigate, setSearchParams])

  const dismissOutcome = useCallback(() => setLastOutcome(null), [])

  // HP: tarik daftar ke bawah untuk memuat ulang (dan angka di menu samping / halaman Modules).
  const refreshList = useCallback(() => {
    reload()
    notifyApprovalQueueChanged()
  }, [reload])
  const pullToRefreshIsEnabled = isPhoneScreen && hasLoadedOnce && !detailIsShown && pendingAction === null
  const { pullDistance, isRefreshingFromPull } = usePullToRefresh({
    isEnabled: pullToRefreshIsEnabled,
    isRefreshing: isLoading,
    onRefresh: refreshList,
  })

  const closeConfirmDialog = useCallback(() => {
    setPendingAction(null)
    setActionErrorMessage(null)
  }, [])

  function askToRun(action: PoGeneralAction, ids: number[]) {
    setActionErrorMessage(null)
    setPendingAction({ action, ids })
  }

  async function runPendingAction(reason: string) {
    if (!pendingAction) return

    setIsRunningAction(true)
    setActionErrorMessage(null)
    try {
      const results =
        pendingAction.action === 'approve'
          ? await approvePoGenerals(approval, pendingAction.ids)
          : await returnPoGeneral(approval, pendingAction.ids[0], reason)
      const processedIds = new Set(results.filter((result) => result.succeeded).map((result) => result.id))

      setLastOutcome({ action: pendingAction.action, results })
      setSelectedIds((previous) => previous.filter((id) => !processedIds.has(id)))
      if (openedPo && processedIds.has(openedPo.id)) closeDetail()
      setPendingAction(null)
      reload()
      // Angka di menu samping dan halaman Modules ikut dimuat ulang.
      notifyApprovalQueueChanged()
    } catch (error) {
      setActionErrorMessage(getReadableErrorMessage(error))
    } finally {
      setIsRunningAction(false)
    }
  }

  if (userHasNoAccess) {
    return (
      <section className="queue-list" aria-labelledby="queue-page-title">
        <BackLink to={backPath} />
        <PoGeneralPageHeading approval={approval} />
        <div className="queue-empty">
          <span className="queue-empty-icon is-danger">
            <ShieldIcon size={22} />
          </span>
          <b>You don't have access to this menu yet</b>
          Ask an admin to turn on the {approval.menuName} menu for you in User Role.
        </div>
      </section>
    )
  }

  const hasSelection = selectedWaitingIds.length > 0
  const selectionBarIsShown = hasSelection && !detailIsShown
  const pendingPos = pendingAction ? data.waiting.filter((po) => pendingAction.ids.includes(po.id)) : []

  // Sama dengan antrean lain: kelas ini dipakai CSS supaya toast tidak menutupi tombol di bawah layar.
  const boardClassNames = ['approval-queue', 'ftr-queue', 'pog-queue']
  if (selectionBarIsShown) boardClassNames.push('has-selection-bar')
  if (detailIsShown) boardClassNames.push(detailReplacesList ? 'is-showing-detail-page' : 'is-showing-detail-drawer')

  return (
    <div className={boardClassNames.join(' ')}>
      {lastOutcome && <PoGeneralResultNotice outcome={lastOutcome} onDismiss={dismissOutcome} />}
      {pullToRefreshIsEnabled && (
        <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshingFromPull} />
      )}

      <div ref={listElement} hidden={detailReplacesList}>
        <PoGeneralList
          backPath={backPath}
          heading={<PoGeneralPageHeading approval={approval} summary={{ waiting: data.waiting, hasLoadedOnce }} />}
          tabs={tabs}
          tab={tab}
          onChangeTab={changeTab}
          tabCounts={hasLoadedOnce ? tabCounts : undefined}
          hasLoadedOnce={hasLoadedOnce}
          isLoading={isLoading}
          errorMessage={errorMessage}
          searchText={searchText}
          onChangeSearchText={changeSearchText}
          matchingCount={visiblePos.length}
          tabTotalCount={tabTotalCount}
          shownPos={shownPos}
          selectedIds={selectedWaitingIds}
          selectableCount={selectableIds.length}
          allSelectableAreSelected={allSelectableAreSelected}
          selectsWithCheckboxes={!isPhoneScreen}
          rowLayout={isWideScreen ? 'row' : 'stacked'}
          onToggleSelection={toggleSelection}
          onSelect={selectOne}
          onSelectAllMatching={selectAllMatching}
          onClearSelection={() => setSelectedIds([])}
          onOpen={openDetail}
          listFooter={
            isPhoneScreen ? (
              <QueueScrollFooter
                shortName="PO"
                shownCount={shownPos.length}
                matchingCount={visiblePos.length}
                totalCount={tabTotalCount}
                onShowMore={showMoreOnPhone}
              />
            ) : (
              <QueuePagination
                shortName="PO"
                pageNumber={pageNumber}
                pageCount={pageCount}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                matchingCount={visiblePos.length}
                totalCount={tabTotalCount}
                onChangePage={goToPage}
                onChangePageSize={changePageSize}
              />
            )
          }
        />
      </div>

      {selectionBarIsShown && (
        <PoGeneralSelectionBar
          selectedCount={selectedWaitingIds.length}
          onApprove={() => askToRun('approve', selectedWaitingIds)}
        />
      )}

      {openedPo && (
        <PoGeneralDetail
          key={`${openedPo.tab}-${openedPo.id}`}
          approval={approval}
          po={openedPo}
          presentation={isPhoneScreen ? 'page' : 'drawer'}
          isCoveredByDialog={pendingAction !== null}
          onRequestAction={(action) => askToRun(action, [openedPo.id])}
          onClose={closeDetail}
        />
      )}

      {pendingAction && (
        <PoGeneralDecisionDialog
          approval={approval}
          action={pendingAction.action}
          pos={pendingPos}
          isRunning={isRunningAction}
          errorMessage={actionErrorMessage}
          onConfirm={runPendingAction}
          onClose={closeConfirmDialog}
        />
      )}
    </div>
  )
}
