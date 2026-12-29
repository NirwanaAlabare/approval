import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { PullToRefreshIndicator } from '@/components/PullToRefreshIndicator'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { usePullToRefresh } from '@/lib/usePullToRefresh'

import { runApprovalActionOnLists } from '../api/listApprovalApi'
import { notifyApprovalQueueChanged } from '../approvalQueueEvents'
import { useApprovalQueueDefinition } from '../approvalQueues'
import { formatDate } from '../formatters'
import type { useListsWaitingForApproval } from '../hooks/useListsWaitingForApproval'
import type { ApprovalAction, ApprovalActionOutcome, PaymentVoucherList } from '../types'
import { ApprovalActionResultNotice } from './ApprovalActionResultNotice'
import { ApprovalPageHeading } from './ApprovalPageHeading'
import { ApprovalQueueList, SelectionActionBar, type QueueSortOrder } from './ApprovalQueueList'
import { ConfirmApprovalActionDialog } from './ConfirmApprovalActionDialog'
import { PaymentVoucherListDetail } from './PaymentVoucherListDetail'
import { QueuePagination, QueueScrollFooter } from './QueuePagination'

const PAGE_SIZE_OPTIONS = [5, 10, 25, 50] as const
const PAGE_SIZE_STORAGE_KEY = 'approval-queue-page-size'
/** Mulai lebar ini isi kartu dokumen berjajar dalam satu baris. */
const WIDE_SCREEN_QUERY = '(min-width: 760px)'
/** HP tanpa halaman: sekian dokumen dulu, lalu bertambah sendiri sebanyak ini setiap daftar digulung sampai bawah. */
const PHONE_LIST_BATCH_SIZE = 20

/** Jumlah baris per halaman yang terakhir dipilih pengguna (disimpan di browser), atau 5. */
function readSavedPageSize(): number {
  const savedPageSize = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
  return PAGE_SIZE_OPTIONS.find((option) => option === savedPageSize) ?? PAGE_SIZE_OPTIONS[0]
}

interface PendingApprovalAction {
  action: ApprovalAction
  plNumbers: string[]
}

interface ApprovalQueueViewProperties {
  /** Data antrean; dimuat di halaman induk karena status "tidak punya akses" juga memakainya. */
  waitingLists: ReturnType<typeof useListsWaitingForApproval>
}

/**
 * Antrean approval: dokumen yang menunggu (kartu di HP, tabel ringkas di layar lebar), dengan pencarian,
 * urutan, pilihan banyak dokumen, detail dokumen (halaman penuh di HP, panel dari kanan di tablet dan PC),
 * dan Approve/Cancel. Di HP daftar tidak dibagi per halaman (bertambah sendiri saat digulung)
 * dan bisa ditarik ke bawah untuk memuat ulang; di tablet dan PC daftar dibagi per halaman.
 */
export function ApprovalQueueView({ waitingLists }: ApprovalQueueViewProperties) {
  const { paymentVoucherLists, hasLoadedOnce, isLoading, errorMessage, reloadPaymentVoucherLists } = waitingLists
  const queue = useApprovalQueueDefinition()

  const listElement = useRef<HTMLDivElement>(null)
  // Di HP memilih dokumen dengan tekan lama; di tablet dan PC dengan kotak centang.
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const isWideScreen = useMatchesMediaQuery(WIDE_SCREEN_QUERY)
  const [searchText, setSearchText] = useState('')
  const [sortOrder, setSortOrder] = useState<QueueSortOrder>('oldest-first')
  const [requestedPageNumber, setRequestedPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState(readSavedPageSize)
  const [phoneShownCount, setPhoneShownCount] = useState(PHONE_LIST_BATCH_SIZE)
  const [selectedPlNumbers, setSelectedPlNumbers] = useState<string[]>([])
  const [pendingAction, setPendingAction] = useState<PendingApprovalAction | null>(null)
  const [isRunningAction, setIsRunningAction] = useState(false)
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null)
  const [lastOutcome, setLastOutcome] = useState<ApprovalActionOutcome | null>(null)

  // Dokumen yang detailnya terbuka disimpan di alamat halaman, supaya tombol Back (HP atau browser)
  // menutup detail, bukan meninggalkan halaman approval.
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const openedPlNumber = searchParams.get(queue.openedDocumentParameter)
  const openedPaymentVoucherList = openedPlNumber
    ? (paymentVoucherLists.find((list) => list.plNumber === openedPlNumber) ?? null)
    : null
  const detailWasOpenedFromQueue = (location.state as { openedFromQueue?: boolean } | null)?.openedFromQueue === true

  // Di HP detail tampil sebagai halaman yang menggantikan daftar: posisi gulir daftar disimpan
  // saat detail dibuka dan dikembalikan saat detail ditutup. Di tablet dan PC detail tampil sebagai
  // panel dari kanan, dan daftarnya tetap di belakang panel.
  const detailIsShown = openedPaymentVoucherList !== null
  const detailReplacesList = detailIsShown && isPhoneScreen
  const listScrollPosition = useRef(0)
  useLayoutEffect(() => {
    window.scrollTo(0, detailReplacesList ? 0 : listScrollPosition.current)
  }, [detailReplacesList])

  const visiblePaymentVoucherLists = useMemo(() => {
    const searchWords = searchText.trim().toLowerCase()
    const matchingLists = searchWords
      ? paymentVoucherLists.filter((list) =>
          [
            list.plNumber,
            list.description,
            list.createdBy,
            formatDate(list.plDate),
            list.firstApproval?.approvedBy,
            list.payingAccount?.name,
            list.payingAccount?.accountNumber,
          ]
            .join(' ')
            .toLowerCase()
            .includes(searchWords),
        )
      : paymentVoucherLists

    // Backend mengirim yang paling lama dibuat lebih dulu.
    return sortOrder === 'newest-first' ? [...matchingLists].reverse() : matchingLists
  }, [paymentVoucherLists, searchText, sortOrder])

  // Setelah daftar dimuat ulang, dokumen yang sudah tidak ada otomatis tidak dihitung sebagai pilihan.
  const existingPlNumbers = new Set(paymentVoucherLists.map((list) => list.plNumber))
  const selectedExistingPlNumbers = selectedPlNumbers.filter((plNumber) => existingPlNumbers.has(plNumber))

  // Halaman dibatasi ke jumlah halaman yang ada, misalnya setelah dokumen di halaman terakhir di-approve.
  const pageCount = Math.max(1, Math.ceil(visiblePaymentVoucherLists.length / pageSize))
  const pageNumber = Math.min(requestedPageNumber, pageCount)
  const shownPaymentVoucherLists = isPhoneScreen
    ? visiblePaymentVoucherLists.slice(0, phoneShownCount)
    : visiblePaymentVoucherLists.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)

  const matchingPlNumbers = visiblePaymentVoucherLists.map((list) => list.plNumber)
  const allMatchingAreSelected = matchingPlNumbers.every((plNumber) => selectedPlNumbers.includes(plNumber))

  function toggleSelection(plNumber: string) {
    setSelectedPlNumbers((previous) =>
      previous.includes(plNumber) ? previous.filter((selected) => selected !== plNumber) : [...previous, plNumber],
    )
  }

  /** Tekan lama kartu: dokumen itu ikut dipilih (tidak dilepas kalau sudah terpilih). */
  function selectOne(plNumber: string) {
    setSelectedPlNumbers((previous) => (previous.includes(plNumber) ? previous : [...previous, plNumber]))
  }

  /** Memilih semua dokumen yang cocok dengan pencarian, termasuk yang ada di halaman lain. */
  function selectAllMatching() {
    setSelectedPlNumbers((previous) => [...new Set([...previous, ...matchingPlNumbers])])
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

  const showMorePaymentVoucherListsOnPhone = useCallback(
    () => setPhoneShownCount((count) => count + PHONE_LIST_BATCH_SIZE),
    [],
  )

  function goToPage(newPageNumber: number) {
    setRequestedPageNumber(newPageNumber)

    // Tombol halaman ada di bawah daftar; kalau awal daftar sudah tergulung ke atas (tertutup navbar),
    // gulung kembali supaya kartu pertama halaman baru langsung terlihat.
    const listTop = listElement.current?.getBoundingClientRect().top
    const navbarHeight = document.querySelector('.navbar')?.getBoundingClientRect().height ?? 64
    if (listTop !== undefined && listTop < navbarHeight) {
      window.scrollBy({ top: listTop - navbarHeight - 16, behavior: 'smooth' })
    }
  }

  function changePageSize(newPageSize: number) {
    // Tetap di halaman yang memuat kartu pertama yang sedang tampil.
    const firstRowIndex = (pageNumber - 1) * pageSize
    setPageSize(newPageSize)
    setRequestedPageNumber(Math.floor(firstRowIndex / newPageSize) + 1)
    localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(newPageSize))
  }

  function openDetail(paymentVoucherList: PaymentVoucherList) {
    listScrollPosition.current = window.scrollY
    setSearchParams(
      { [queue.openedDocumentParameter]: paymentVoucherList.plNumber },
      { state: { openedFromQueue: true } },
    )
  }

  const closeDetail = useCallback(() => {
    // Kalau detail dibuka dari daftar, kembali satu langkah (sama dengan tombol Back browser).
    // Kalau halaman dibuka langsung dengan ?pvl=... (atau ?pl=...), parameternya saja yang dihapus.
    if (detailWasOpenedFromQueue) navigate(-1)
    else setSearchParams({}, { replace: true })
  }, [detailWasOpenedFromQueue, navigate, setSearchParams])

  const dismissOutcome = useCallback(() => setLastOutcome(null), [])

  // HP: tarik daftar ke bawah untuk memuat ulang antrean (dan angka di menu samping / halaman Modules).
  const refreshQueue = useCallback(() => {
    reloadPaymentVoucherLists()
    notifyApprovalQueueChanged()
  }, [reloadPaymentVoucherLists])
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

  function askToRun(action: ApprovalAction, plNumbers: string[]) {
    setActionErrorMessage(null)
    setPendingAction({ action, plNumbers })
  }

  async function runPendingAction(reason: string) {
    if (!pendingAction) return

    setIsRunningAction(true)
    setActionErrorMessage(null)

    try {
      const results = await runApprovalActionOnLists(queue, pendingAction.action, pendingAction.plNumbers, reason)
      const processedPlNumbers = new Set(results.filter((result) => result.succeeded).map((result) => result.plNumber))

      setLastOutcome({ action: pendingAction.action, results })
      setSelectedPlNumbers((previous) => previous.filter((plNumber) => !processedPlNumbers.has(plNumber)))
      if (openedPaymentVoucherList && processedPlNumbers.has(openedPaymentVoucherList.plNumber)) {
        closeDetail()
      }
      setPendingAction(null)
      reloadPaymentVoucherLists()
      // Angka di menu samping dan halaman Modules ikut dimuat ulang.
      notifyApprovalQueueChanged()
    } catch (error) {
      setActionErrorMessage(getReadableErrorMessage(error))
    } finally {
      setIsRunningAction(false)
    }
  }

  const hasSelection = selectedExistingPlNumbers.length > 0
  const selectionBarIsShown = hasSelection && !detailIsShown

  // Kelas has-selection-bar dan is-showing-detail-* dipakai CSS supaya toast hasil tidak menutupi
  // tombol Cancel/Approve di bawah layar.
  const queueClassNames = ['approval-queue']
  if (selectionBarIsShown) queueClassNames.push('has-selection-bar')
  if (detailIsShown) queueClassNames.push(detailReplacesList ? 'is-showing-detail-page' : 'is-showing-detail-drawer')

  return (
    <div className={queueClassNames.join(' ')}>
      {lastOutcome && <ApprovalActionResultNotice outcome={lastOutcome} onDismiss={dismissOutcome} />}
      {pullToRefreshIsEnabled && (
        <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshingFromPull} />
      )}

      <div ref={listElement} hidden={detailReplacesList}>
        <ApprovalQueueList
          heading={<ApprovalPageHeading queueSummary={{ paymentVoucherLists, hasLoadedOnce }} />}
          totalCount={paymentVoucherLists.length}
          hasLoadedOnce={hasLoadedOnce}
          isLoading={isLoading}
          errorMessage={errorMessage}
          searchText={searchText}
          onChangeSearchText={changeSearchText}
          sortOrder={sortOrder}
          onToggleSortOrder={toggleSortOrder}
          matchingCount={visiblePaymentVoucherLists.length}
          shownPaymentVoucherLists={shownPaymentVoucherLists}
          selectedPlNumbers={selectedExistingPlNumbers}
          allMatchingAreSelected={allMatchingAreSelected}
          selectsWithCheckboxes={!isPhoneScreen}
          cardLayout={isWideScreen ? 'row' : 'stacked'}
          onToggleSelection={toggleSelection}
          onSelect={selectOne}
          onSelectAllMatching={selectAllMatching}
          onClearSelection={() => setSelectedPlNumbers([])}
          onOpen={openDetail}
          listFooter={
            isPhoneScreen ? (
              <QueueScrollFooter
                shortName={queue.shortName}
                shownCount={shownPaymentVoucherLists.length}
                matchingCount={visiblePaymentVoucherLists.length}
                totalCount={paymentVoucherLists.length}
                onShowMore={showMorePaymentVoucherListsOnPhone}
              />
            ) : (
              <QueuePagination
                shortName={queue.shortName}
                pageNumber={pageNumber}
                pageCount={pageCount}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                matchingCount={visiblePaymentVoucherLists.length}
                totalCount={paymentVoucherLists.length}
                onChangePage={goToPage}
                onChangePageSize={changePageSize}
              />
            )
          }
        />
      </div>

      {selectionBarIsShown && (
        <SelectionActionBar
          selectedCount={selectedExistingPlNumbers.length}
          onChooseAction={(action) => askToRun(action, selectedExistingPlNumbers)}
        />
      )}

      {openedPaymentVoucherList && (
        <PaymentVoucherListDetail
          key={openedPaymentVoucherList.plNumber}
          paymentVoucherList={openedPaymentVoucherList}
          presentation={isPhoneScreen ? 'page' : 'drawer'}
          isCoveredByDialog={pendingAction !== null}
          onRequestAction={(action) => askToRun(action, [openedPaymentVoucherList.plNumber])}
          onClose={closeDetail}
        />
      )}

      {pendingAction && (
        <ConfirmApprovalActionDialog
          action={pendingAction.action}
          plNumbers={pendingAction.plNumbers}
          isRunning={isRunningAction}
          errorMessage={actionErrorMessage}
          onConfirm={runPendingAction}
          onClose={closeConfirmDialog}
        />
      )}
    </div>
  )
}
