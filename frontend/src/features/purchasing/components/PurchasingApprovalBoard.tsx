import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { BackLink } from '@/components/BackLink'
import { ShieldIcon } from '@/components/icons'
import { PullToRefreshIndicator } from '@/components/PullToRefreshIndicator'
import { formatDate, notifyApprovalQueueChanged, QueuePagination, QueueScrollFooter } from '@/features/approval'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { usePullToRefresh } from '@/lib/usePullToRefresh'

import { runPurchasingAction } from '../api/purchasingApprovalApi'
import { useFtrsWaitingForApproval } from '../hooks/useFtrsWaitingForApproval'
import { OPENED_FTR_PARAMETER, type PurchasingApprovalDefinition } from '../purchasingApprovals'
import type { FtrDocument, PurchasingAction, PurchasingActionOutcome } from '../types'
import { FtrDocumentDetail } from './FtrDocumentDetail'
import { FtrQueueList, FtrSelectionActionBar, type FtrSortOrder } from './FtrQueueList'
import { PurchasingDecisionDialog } from './PurchasingDecisionDialog'
import { PurchasingPageHeading } from './PurchasingPageHeading'
import { PurchasingResultNotice } from './PurchasingResultNotice'

/** Sama dengan antrean Finance: pilihan jumlah baris per halaman dan tempat menyimpannya. */
const PAGE_SIZE_OPTIONS = [5, 10, 25, 50] as const
const PAGE_SIZE_STORAGE_KEY = 'approval-queue-page-size'
/** Mulai lebar ini isi kartu FTR berjajar dalam satu baris. */
const WIDE_SCREEN_QUERY = '(min-width: 760px)'
/** HP tanpa halaman: sekian FTR dulu, lalu bertambah sebanyak ini setiap daftar digulung sampai bawah. */
const PHONE_LIST_BATCH_SIZE = 20

function readSavedPageSize(): number {
  const savedPageSize = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
  return PAGE_SIZE_OPTIONS.find((option) => option === savedPageSize) ?? PAGE_SIZE_OPTIONS[0]
}

interface PendingAction {
  action: PurchasingAction
  numbers: string[]
}

interface PurchasingApprovalBoardProperties {
  approval: PurchasingApprovalDefinition
  /** Tujuan tombol Back (halaman grup Purchasing). */
  backPath: string
}

/**
 * Halaman FTR CBD / FTR DP dengan tampilan dan perilaku antrean Finance (tabel ringkas di layar lebar, kartu di HP,
 * panel detail, kotak konfirmasi, toast hasil), berisi data halaman approve_ftrcbd.php / approve_ftrdp.php: FTR
 * berstatus draft. Semua FTR dimuat sekaligus; pencarian, urutan dan halaman dikerjakan di browser.
 */
export function PurchasingApprovalBoard({ approval, backPath }: PurchasingApprovalBoardProperties) {
  const { ftrs, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload } = useFtrsWaitingForApproval(approval)

  const listElement = useRef<HTMLDivElement>(null)
  // Di HP memilih FTR dengan tekan lama; di tablet dan PC dengan kotak centang.
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const isWideScreen = useMatchesMediaQuery(WIDE_SCREEN_QUERY)
  const [searchText, setSearchText] = useState('')
  const [sortOrder, setSortOrder] = useState<FtrSortOrder>('oldest-first')
  const [requestedPageNumber, setRequestedPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState(readSavedPageSize)
  const [phoneShownCount, setPhoneShownCount] = useState(PHONE_LIST_BATCH_SIZE)
  const [selectedNumbers, setSelectedNumbers] = useState<string[]>([])
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [isRunningAction, setIsRunningAction] = useState(false)
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null)
  const [lastOutcome, setLastOutcome] = useState<PurchasingActionOutcome | null>(null)

  // FTR yang detailnya terbuka disimpan di alamat halaman (?ftr=...), supaya tombol Back menutup detail.
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const openedNumber = searchParams.get(OPENED_FTR_PARAMETER)
  const openedFtr = openedNumber ? (ftrs.find((ftr) => ftr.number === openedNumber) ?? null) : null
  const detailWasOpenedFromQueue = (location.state as { openedFromQueue?: boolean } | null)?.openedFromQueue === true

  // Di HP detail menggantikan daftar: posisi gulir daftar disimpan saat detail dibuka dan dikembalikan saat ditutup.
  const detailIsShown = openedFtr !== null
  const detailReplacesList = detailIsShown && isPhoneScreen
  const listScrollPosition = useRef(0)
  useLayoutEffect(() => {
    window.scrollTo(0, detailReplacesList ? 0 : listScrollPosition.current)
  }, [detailReplacesList])

  const visibleFtrs = useMemo(() => {
    const searchWords = searchText.trim().toLowerCase()
    const matchingFtrs = searchWords
      ? ftrs.filter((ftr) =>
          [ftr.number, ftr.supplier, ftr.createdBy, formatDate(ftr.date), ...ftr.poNumbers]
            .join(' ')
            .toLowerCase()
            .includes(searchWords),
        )
      : ftrs

    // Backend mengirim yang paling lama dibuat lebih dulu.
    return sortOrder === 'newest-first' ? [...matchingFtrs].reverse() : matchingFtrs
  }, [ftrs, searchText, sortOrder])

  // Setelah daftar dimuat ulang, FTR yang sudah tidak ada otomatis tidak dihitung sebagai pilihan.
  const existingNumbers = new Set(ftrs.map((ftr) => ftr.number))
  const selectedExistingNumbers = selectedNumbers.filter((number) => existingNumbers.has(number))

  // Halaman dibatasi ke jumlah halaman yang ada, misalnya setelah FTR di halaman terakhir di-approve.
  const pageCount = Math.max(1, Math.ceil(visibleFtrs.length / pageSize))
  const pageNumber = Math.min(requestedPageNumber, pageCount)
  const shownFtrs = isPhoneScreen
    ? visibleFtrs.slice(0, phoneShownCount)
    : visibleFtrs.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)

  const matchingNumbers = visibleFtrs.map((ftr) => ftr.number)
  const allMatchingAreSelected = matchingNumbers.every((number) => selectedNumbers.includes(number))

  function toggleSelection(number: string) {
    setSelectedNumbers((previous) =>
      previous.includes(number) ? previous.filter((selected) => selected !== number) : [...previous, number],
    )
  }

  /** Tekan lama kartu: FTR itu ikut dipilih (tidak dilepas kalau sudah terpilih). */
  function selectOne(number: string) {
    setSelectedNumbers((previous) => (previous.includes(number) ? previous : [...previous, number]))
  }

  /** Memilih semua FTR yang cocok dengan pencarian, termasuk yang ada di halaman lain. */
  function selectAllMatching() {
    setSelectedNumbers((previous) => [...new Set([...previous, ...matchingNumbers])])
  }

  function changeSearchText(newSearchText: string) {
    setSearchText(newSearchText)
    setRequestedPageNumber(1)
    setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
  }

  function toggleSortOrder() {
    setSortOrder((previous) => (previous === 'oldest-first' ? 'newest-first' : 'oldest-first'))
    setRequestedPageNumber(1)
    setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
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

  function openDetail(ftr: FtrDocument) {
    listScrollPosition.current = window.scrollY
    setSearchParams({ [OPENED_FTR_PARAMETER]: ftr.number }, { state: { openedFromQueue: true } })
  }

  const closeDetail = useCallback(() => {
    // Kalau detail dibuka dari daftar, kembali satu langkah (sama dengan tombol Back browser).
    // Kalau halaman dibuka langsung dengan ?ftr=..., parameternya saja yang dihapus.
    if (detailWasOpenedFromQueue) navigate(-1)
    else setSearchParams({}, { replace: true })
  }, [detailWasOpenedFromQueue, navigate, setSearchParams])

  const dismissOutcome = useCallback(() => setLastOutcome(null), [])

  // HP: tarik daftar ke bawah untuk memuat ulang (dan angka di menu samping / halaman Modules).
  const refreshQueue = useCallback(() => {
    reload()
    notifyApprovalQueueChanged()
  }, [reload])
  const pullToRefreshIsEnabled = isPhoneScreen && hasLoadedOnce && !detailIsShown && pendingAction === null
  const { pullDistance, isRefreshingFromPull } = usePullToRefresh({
    isEnabled: pullToRefreshIsEnabled,
    isRefreshing: isLoading,
    onRefresh: refreshQueue,
  })

  const closeConfirmDialog = useCallback(() => {
    setPendingAction(null)
    setActionErrorMessage(null)
  }, [])

  function askToRun(action: PurchasingAction, numbers: string[]) {
    setActionErrorMessage(null)
    setPendingAction({ action, numbers })
  }

  async function runPendingAction(reason: string) {
    if (!pendingAction) return

    setIsRunningAction(true)
    setActionErrorMessage(null)
    try {
      const results = await runPurchasingAction(approval, pendingAction.action, pendingAction.numbers, reason)
      const processedNumbers = new Set(results.filter((result) => result.succeeded).map((result) => result.number))

      setLastOutcome({ action: pendingAction.action, results })
      setSelectedNumbers((previous) => previous.filter((number) => !processedNumbers.has(number)))
      if (openedFtr && processedNumbers.has(openedFtr.number)) closeDetail()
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
        <PurchasingPageHeading approval={approval} />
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

  const hasSelection = selectedExistingNumbers.length > 0
  const selectionBarIsShown = hasSelection && !detailIsShown

  // Sama dengan antrean Finance: kelas ini dipakai CSS supaya toast tidak menutupi tombol di bawah layar.
  const boardClassNames = ['approval-queue', 'ftr-queue']
  if (selectionBarIsShown) boardClassNames.push('has-selection-bar')
  if (detailIsShown) boardClassNames.push(detailReplacesList ? 'is-showing-detail-page' : 'is-showing-detail-drawer')

  return (
    <div className={boardClassNames.join(' ')}>
      {lastOutcome && <PurchasingResultNotice approval={approval} outcome={lastOutcome} onDismiss={dismissOutcome} />}
      {pullToRefreshIsEnabled && (
        <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshingFromPull} />
      )}

      <div ref={listElement} hidden={detailReplacesList}>
        <FtrQueueList
          approval={approval}
          backPath={backPath}
          heading={<PurchasingPageHeading approval={approval} queueSummary={{ ftrs, hasLoadedOnce }} />}
          totalCount={ftrs.length}
          hasLoadedOnce={hasLoadedOnce}
          isLoading={isLoading}
          errorMessage={errorMessage}
          searchText={searchText}
          onChangeSearchText={changeSearchText}
          sortOrder={sortOrder}
          onToggleSortOrder={toggleSortOrder}
          matchingCount={visibleFtrs.length}
          shownFtrs={shownFtrs}
          selectedNumbers={selectedExistingNumbers}
          allMatchingAreSelected={allMatchingAreSelected}
          selectsWithCheckboxes={!isPhoneScreen}
          rowLayout={isWideScreen ? 'row' : 'stacked'}
          onToggleSelection={toggleSelection}
          onSelect={selectOne}
          onSelectAllMatching={selectAllMatching}
          onClearSelection={() => setSelectedNumbers([])}
          onOpen={openDetail}
          listFooter={
            isPhoneScreen ? (
              <QueueScrollFooter
                shortName={approval.documentName}
                shownCount={shownFtrs.length}
                matchingCount={visibleFtrs.length}
                totalCount={ftrs.length}
                onShowMore={showMoreOnPhone}
              />
            ) : (
              <QueuePagination
                shortName={approval.documentName}
                pageNumber={pageNumber}
                pageCount={pageCount}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                matchingCount={visibleFtrs.length}
                totalCount={ftrs.length}
                onChangePage={goToPage}
                onChangePageSize={changePageSize}
              />
            )
          }
        />
      </div>

      {selectionBarIsShown && (
        <FtrSelectionActionBar
          approval={approval}
          selectedCount={selectedExistingNumbers.length}
          onChooseAction={(action) => askToRun(action, selectedExistingNumbers)}
        />
      )}

      {openedFtr && (
        <FtrDocumentDetail
          key={openedFtr.number}
          approval={approval}
          ftr={openedFtr}
          presentation={isPhoneScreen ? 'page' : 'drawer'}
          isCoveredByDialog={pendingAction !== null}
          onRequestAction={(action) => askToRun(action, [openedFtr.number])}
          onClose={closeDetail}
        />
      )}

      {pendingAction && (
        <PurchasingDecisionDialog
          approval={approval}
          action={pendingAction.action}
          numbers={pendingAction.numbers}
          isRunning={isRunningAction}
          errorMessage={actionErrorMessage}
          onConfirm={runPendingAction}
          onClose={closeConfirmDialog}
        />
      )}
    </div>
  )
}
