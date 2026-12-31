import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { BackLink } from '@/components/BackLink'
import { ShieldIcon } from '@/components/icons'
import { PullToRefreshIndicator } from '@/components/PullToRefreshIndicator'
import { notifyApprovalQueueChanged, QueuePagination, QueueScrollFooter } from '@/features/approval'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { usePullToRefresh } from '@/lib/usePullToRefresh'

import { approveGeneralRequests, rejectGeneralRequest } from '../api/generalRequestApi'
import {
  GENERAL_REQUEST_APPROVAL,
  GENERAL_REQUEST_TABS,
  getSearchableText,
  OPENED_GENERAL_REQUEST_PARAMETER,
} from '../generalRequests'
import { useGeneralRequests } from '../hooks/useGeneralRequests'
import type { GeneralRequest, GeneralRequestAction, GeneralRequestActionOutcome, GeneralRequestTab } from '../types'
import { GeneralRequestDecisionDialog } from './GeneralRequestDecisionDialog'
import { GeneralRequestDetail } from './GeneralRequestDetail'
import { GeneralRequestList, GeneralRequestSelectionBar } from './GeneralRequestList'
import { GeneralRequestPageHeading } from './GeneralRequestPageHeading'
import { GeneralRequestResultNotice } from './GeneralRequestResultNotice'

/** Sama dengan antrean lain: pilihan jumlah baris per halaman dan tempat menyimpannya. */
const PAGE_SIZE_OPTIONS = [5, 10, 25, 50] as const
const PAGE_SIZE_STORAGE_KEY = 'approval-queue-page-size'
/** Mulai lebar ini isi kartu request berjajar dalam satu baris. */
const WIDE_SCREEN_QUERY = '(min-width: 760px)'
/** HP tanpa halaman: sekian request dulu, lalu bertambah sebanyak ini setiap daftar digulung sampai bawah. */
const PHONE_LIST_BATCH_SIZE = 20

function readSavedPageSize(): number {
  const savedPageSize = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
  return PAGE_SIZE_OPTIONS.find((option) => option === savedPageSize) ?? PAGE_SIZE_OPTIONS[0]
}

interface PendingAction {
  action: GeneralRequestAction
  ids: number[]
}

/**
 * Halaman Approval General Request dengan tampilan dan perilaku antrean lain (tabel ringkas di layar lebar, kartu di
 * HP, panel detail, kotak konfirmasi, toast hasil), berisi data halaman approval General Request NDS: request yang
 * memilih user ini sebagai approver, dibagi ke tab Waiting for me, Approved, Rejected dan Cancelled. Semua request
 * dimuat sekaligus; tab, pencarian dan halaman dikerjakan di browser (sama dengan NDS).
 */
export function GeneralRequestBoard({ backPath }: { backPath: string }) {
  const { requests, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload } = useGeneralRequests()

  const listElement = useRef<HTMLDivElement>(null)
  // Di HP memilih request dengan tekan lama; di tablet dan PC dengan kotak centang.
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const isWideScreen = useMatchesMediaQuery(WIDE_SCREEN_QUERY)
  const [tab, setTab] = useState<GeneralRequestTab>('waiting')
  const [searchText, setSearchText] = useState('')
  const [requestedPageNumber, setRequestedPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState(readSavedPageSize)
  const [phoneShownCount, setPhoneShownCount] = useState(PHONE_LIST_BATCH_SIZE)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [isRunningAction, setIsRunningAction] = useState(false)
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null)
  const [lastOutcome, setLastOutcome] = useState<GeneralRequestActionOutcome | null>(null)

  // Request yang detailnya terbuka disimpan di alamat halaman (?request=...), supaya tombol Back menutup detail.
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const openedNumber = searchParams.get(OPENED_GENERAL_REQUEST_PARAMETER)
  const openedRequest = openedNumber ? (requests.find((request) => request.number === openedNumber) ?? null) : null
  const detailWasOpenedFromQueue = (location.state as { openedFromQueue?: boolean } | null)?.openedFromQueue === true

  // Di HP detail menggantikan daftar: posisi gulir daftar disimpan saat detail dibuka dan dikembalikan saat ditutup.
  const detailIsShown = openedRequest !== null
  const detailReplacesList = detailIsShown && isPhoneScreen
  const listScrollPosition = useRef(0)
  useLayoutEffect(() => {
    window.scrollTo(0, detailReplacesList ? 0 : listScrollPosition.current)
  }, [detailReplacesList])

  // Request yang cocok dengan pencarian (semua tab), lalu per tab. Angka di tab mengikuti pencarian.
  const matchingRequests = useMemo(() => {
    const searchWords = searchText.trim().toLowerCase()
    return searchWords ? requests.filter((request) => getSearchableText(request).includes(searchWords)) : requests
  }, [requests, searchText])
  const tabCounts = useMemo(() => {
    const counts = Object.fromEntries(GENERAL_REQUEST_TABS.map((definition) => [definition.id, 0])) as Record<
      GeneralRequestTab,
      number
    >
    for (const request of matchingRequests) counts[request.tab] += 1
    return counts
  }, [matchingRequests])
  const visibleRequests = matchingRequests.filter((request) => request.tab === tab)
  const tabTotalCount = requests.filter((request) => request.tab === tab).length

  // Setelah daftar dimuat ulang, request yang sudah tidak bisa diputuskan otomatis tidak dihitung sebagai pilihan.
  const decidableIds = new Set(requests.filter((request) => request.canDecide).map((request) => request.id))
  const selectedDecidableIds = selectedIds.filter((id) => decidableIds.has(id))
  const selectableIds = visibleRequests.filter((request) => request.canDecide).map((request) => request.id)
  const allSelectableAreSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.includes(id))

  // Halaman dibatasi ke jumlah halaman yang ada, misalnya setelah request di halaman terakhir di-approve.
  const pageCount = Math.max(1, Math.ceil(visibleRequests.length / pageSize))
  const pageNumber = Math.min(requestedPageNumber, pageCount)
  const shownRequests = isPhoneScreen
    ? visibleRequests.slice(0, phoneShownCount)
    : visibleRequests.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)

  function toggleSelection(id: number) {
    if (!decidableIds.has(id)) return
    setSelectedIds((previous) =>
      previous.includes(id) ? previous.filter((selected) => selected !== id) : [...previous, id],
    )
  }

  /** Tekan lama kartu: request itu ikut dipilih (tidak dilepas kalau sudah terpilih). */
  function selectOne(id: number) {
    if (!decidableIds.has(id)) return
    setSelectedIds((previous) => (previous.includes(id) ? previous : [...previous, id]))
  }

  /** Memilih semua request yang cocok dan bisa diputuskan, termasuk yang ada di halaman lain. */
  function selectAllMatching() {
    setSelectedIds((previous) => [...new Set([...previous, ...selectableIds])])
  }

  function resetListPosition() {
    setRequestedPageNumber(1)
    setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
  }

  function changeTab(newTab: GeneralRequestTab) {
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

  function openDetail(request: GeneralRequest) {
    listScrollPosition.current = window.scrollY
    setSearchParams({ [OPENED_GENERAL_REQUEST_PARAMETER]: request.number }, { state: { openedFromQueue: true } })
  }

  const closeDetail = useCallback(() => {
    // Kalau detail dibuka dari daftar, kembali satu langkah (sama dengan tombol Back browser).
    // Kalau halaman dibuka langsung dengan ?request=..., parameternya saja yang dihapus.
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

  function askToRun(action: GeneralRequestAction, ids: number[]) {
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
          ? await approveGeneralRequests(pendingAction.ids)
          : await rejectGeneralRequest(pendingAction.ids[0], reason)
      const processedIds = new Set(results.filter((result) => result.succeeded).map((result) => result.id))

      setLastOutcome({ action: pendingAction.action, results })
      setSelectedIds((previous) => previous.filter((id) => !processedIds.has(id)))
      if (openedRequest && processedIds.has(openedRequest.id)) closeDetail()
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
        <GeneralRequestPageHeading />
        <div className="queue-empty">
          <span className="queue-empty-icon is-danger">
            <ShieldIcon size={22} />
          </span>
          <b>You don't have access to this menu yet</b>
          Ask an admin to turn on the {GENERAL_REQUEST_APPROVAL.menuName} menu for you in User Role.
        </div>
      </section>
    )
  }

  const hasSelection = selectedDecidableIds.length > 0
  const selectionBarIsShown = hasSelection && !detailIsShown
  const pendingRequests = pendingAction ? requests.filter((request) => pendingAction.ids.includes(request.id)) : []

  // Sama dengan antrean lain: kelas ini dipakai CSS supaya toast tidak menutupi tombol di bawah layar.
  const boardClassNames = ['approval-queue', 'ftr-queue', 'gr-queue']
  if (selectionBarIsShown) boardClassNames.push('has-selection-bar')
  if (detailIsShown) boardClassNames.push(detailReplacesList ? 'is-showing-detail-page' : 'is-showing-detail-drawer')

  return (
    <div className={boardClassNames.join(' ')}>
      {lastOutcome && <GeneralRequestResultNotice outcome={lastOutcome} onDismiss={dismissOutcome} />}
      {pullToRefreshIsEnabled && (
        <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshingFromPull} />
      )}

      <div ref={listElement} hidden={detailReplacesList}>
        <GeneralRequestList
          backPath={backPath}
          heading={<GeneralRequestPageHeading summary={{ requests, hasLoadedOnce }} />}
          tab={tab}
          onChangeTab={changeTab}
          tabCounts={hasLoadedOnce ? tabCounts : undefined}
          hasLoadedOnce={hasLoadedOnce}
          isLoading={isLoading}
          errorMessage={errorMessage}
          searchText={searchText}
          onChangeSearchText={changeSearchText}
          matchingCount={visibleRequests.length}
          tabTotalCount={tabTotalCount}
          shownRequests={shownRequests}
          selectedIds={selectedDecidableIds}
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
                shortName="request"
                shownCount={shownRequests.length}
                matchingCount={visibleRequests.length}
                totalCount={tabTotalCount}
                onShowMore={showMoreOnPhone}
              />
            ) : (
              <QueuePagination
                shortName="request"
                pageNumber={pageNumber}
                pageCount={pageCount}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                matchingCount={visibleRequests.length}
                totalCount={tabTotalCount}
                onChangePage={goToPage}
                onChangePageSize={changePageSize}
              />
            )
          }
        />
      </div>

      {selectionBarIsShown && (
        <GeneralRequestSelectionBar
          selectedCount={selectedDecidableIds.length}
          onApprove={() => askToRun('approve', selectedDecidableIds)}
        />
      )}

      {openedRequest && (
        <GeneralRequestDetail
          key={openedRequest.id}
          request={openedRequest}
          presentation={isPhoneScreen ? 'page' : 'drawer'}
          isCoveredByDialog={pendingAction !== null}
          onRequestAction={(action) => askToRun(action, [openedRequest.id])}
          onClose={closeDetail}
        />
      )}

      {pendingAction && (
        <GeneralRequestDecisionDialog
          action={pendingAction.action}
          requests={pendingRequests}
          isRunning={isRunningAction}
          errorMessage={actionErrorMessage}
          onConfirm={runPendingAction}
          onClose={closeConfirmDialog}
        />
      )}
    </div>
  )
}
