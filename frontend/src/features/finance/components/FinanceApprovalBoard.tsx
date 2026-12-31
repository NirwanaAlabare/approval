import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { BackLink } from '@/components/BackLink'
import { ShieldIcon } from '@/components/icons'
import { PullToRefreshIndicator } from '@/components/PullToRefreshIndicator'
import { formatDate, notifyApprovalQueueChanged, QueuePagination, QueueScrollFooter } from '@/features/approval'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { usePullToRefresh } from '@/lib/usePullToRefresh'

import { runFinanceAction } from '../api/financeApprovalApi'
import {
  ALL_TYPES_TAB,
  OPENED_FINANCE_DOCUMENT_PARAMETER,
  type FinanceApprovalDefinition,
} from '../financeApprovals'
import { describeFinanceDocument } from '../financeFormat'
import { useFinanceDocuments } from '../hooks/useFinanceDocuments'
import type { FinanceAction, FinanceActionOutcome, FinanceDocument } from '../types'
import { FinanceDecisionDialog } from './FinanceDecisionDialog'
import { FinanceDocumentDetail } from './FinanceDocumentDetail'
import { FinancePageHeading } from './FinancePageHeading'
import { FinanceQueueList, FinanceSelectionActionBar, type FinanceSortOrder } from './FinanceQueueList'
import { FinanceResultNotice } from './FinanceResultNotice'

/** Sama dengan antrean Finance: pilihan jumlah baris per halaman dan tempat menyimpannya. */
const PAGE_SIZE_OPTIONS = [5, 10, 25, 50] as const
const PAGE_SIZE_STORAGE_KEY = 'approval-queue-page-size'
/** Mulai lebar ini isi kartu dokumen berjajar dalam satu baris. */
const WIDE_SCREEN_QUERY = '(min-width: 760px)'
/** HP tanpa halaman: sekian dokumen dulu, lalu bertambah sebanyak ini setiap daftar digulung sampai bawah. */
const PHONE_LIST_BATCH_SIZE = 20

function readSavedPageSize(): number {
  const savedPageSize = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
  return PAGE_SIZE_OPTIONS.find((option) => option === savedPageSize) ?? PAGE_SIZE_OPTIONS[0]
}

interface PendingAction {
  action: FinanceAction
  numbers: string[]
}

interface FinanceApprovalBoardProperties {
  approval: FinanceApprovalDefinition
  /** Tujuan tombol Back (halaman grup Finance). */
  backPath: string
}

/**
 * Halaman satu menu approval Finance dengan tampilan dan perilaku antrean PVL (tabel ringkas di layar lebar, kartu di
 * HP, panel detail, kotak konfirmasi, toast hasil), berisi data halaman approval PHP-nya. Semua dokumen dimuat
 * sekaligus; tab tipe, pencarian, urutan dan halaman dikerjakan di browser (sama dengan DataTable di halaman PHP).
 */
export function FinanceApprovalBoard({ approval, backPath }: FinanceApprovalBoardProperties) {
  const { documents, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload } = useFinanceDocuments(approval)

  const listElement = useRef<HTMLDivElement>(null)
  // Di HP memilih dokumen dengan tekan lama; di tablet dan PC dengan kotak centang.
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const isWideScreen = useMatchesMediaQuery(WIDE_SCREEN_QUERY)
  const [typeTab, setTypeTab] = useState<string>(ALL_TYPES_TAB)
  const [searchText, setSearchText] = useState('')
  const [sortOrder, setSortOrder] = useState<FinanceSortOrder>('oldest-first')
  const [requestedPageNumber, setRequestedPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState(readSavedPageSize)
  const [phoneShownCount, setPhoneShownCount] = useState(PHONE_LIST_BATCH_SIZE)
  const [selectedNumbers, setSelectedNumbers] = useState<string[]>([])
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [isRunningAction, setIsRunningAction] = useState(false)
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null)
  const [lastOutcome, setLastOutcome] = useState<FinanceActionOutcome | null>(null)

  // Dokumen yang detailnya terbuka disimpan di alamat halaman (?doc=...), supaya tombol Back menutup detail.
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const openedNumber = searchParams.get(OPENED_FINANCE_DOCUMENT_PARAMETER)
  const openedDocument = openedNumber ? (documents.find((document) => document.number === openedNumber) ?? null) : null
  const detailWasOpenedFromQueue = (location.state as { openedFromQueue?: boolean } | null)?.openedFromQueue === true

  // Di HP detail menggantikan daftar: posisi gulir daftar disimpan saat detail dibuka dan dikembalikan saat ditutup.
  const detailIsShown = openedDocument !== null
  const detailReplacesList = detailIsShown && isPhoneScreen
  const listScrollPosition = useRef(0)
  useLayoutEffect(() => {
    window.scrollTo(0, detailReplacesList ? 0 : listScrollPosition.current)
  }, [detailReplacesList])

  // Jumlah dokumen per tab tipe (tab "All" = semuanya).
  const typeCounts = useMemo(() => {
    if (approval.typeTabs.length === 0 || !hasLoadedOnce) return null
    const counts: Record<string, number> = { [ALL_TYPES_TAB]: documents.length }
    for (const tab of approval.typeTabs) counts[tab.type] = 0
    for (const document of documents) counts[document.type] = (counts[document.type] ?? 0) + 1
    return counts
  }, [approval, documents, hasLoadedOnce])

  const documentsOfTab = useMemo(
    () => (typeTab === ALL_TYPES_TAB ? documents : documents.filter((document) => document.type === typeTab)),
    [documents, typeTab],
  )

  const visibleDocuments = useMemo(() => {
    const searchWords = searchText.trim().toLowerCase()
    const matchingDocuments = searchWords
      ? documentsOfTab.filter((document) =>
          [
            document.displayNumber,
            describeFinanceDocument(approval, document),
            document.type,
            document.createdBy,
            formatDate(document.date),
          ]
            .join(' ')
            .toLowerCase()
            .includes(searchWords),
        )
      : documentsOfTab

    // Backend mengirim yang paling lama menunggu lebih dulu.
    return sortOrder === 'newest-first' ? [...matchingDocuments].reverse() : matchingDocuments
  }, [approval, documentsOfTab, searchText, sortOrder])

  // Setelah daftar dimuat ulang, dokumen yang sudah tidak ada otomatis tidak dihitung sebagai pilihan.
  const existingNumbers = new Set(documents.map((document) => document.number))
  const selectedExistingNumbers = selectedNumbers.filter((number) => existingNumbers.has(number))

  // Halaman dibatasi ke jumlah halaman yang ada, misalnya setelah dokumen di halaman terakhir di-approve.
  const pageCount = Math.max(1, Math.ceil(visibleDocuments.length / pageSize))
  const pageNumber = Math.min(requestedPageNumber, pageCount)
  const shownDocuments = isPhoneScreen
    ? visibleDocuments.slice(0, phoneShownCount)
    : visibleDocuments.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)

  const matchingNumbers = visibleDocuments.map((document) => document.number)
  const allMatchingAreSelected = matchingNumbers.every((number) => selectedNumbers.includes(number))

  /** Nomor tampilan untuk kunci dokumen (di antrean bertipe kuncinya "Tipe|nomor"). */
  const displayNumberOf = useCallback(
    (number: string) => documents.find((document) => document.number === number)?.displayNumber ?? number,
    [documents],
  )

  function toggleSelection(number: string) {
    setSelectedNumbers((previous) =>
      previous.includes(number) ? previous.filter((selected) => selected !== number) : [...previous, number],
    )
  }

  /** Tekan lama kartu: dokumen itu ikut dipilih (tidak dilepas kalau sudah terpilih). */
  function selectOne(number: string) {
    setSelectedNumbers((previous) => (previous.includes(number) ? previous : [...previous, number]))
  }

  /** Memilih semua dokumen yang cocok dengan tab dan pencarian, termasuk yang ada di halaman lain. */
  function selectAllMatching() {
    setSelectedNumbers((previous) => [...new Set([...previous, ...matchingNumbers])])
  }

  function resetListPosition() {
    setRequestedPageNumber(1)
    setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
  }

  function changeTypeTab(newTypeTab: string) {
    setTypeTab(newTypeTab)
    resetListPosition()
  }

  function changeSearchText(newSearchText: string) {
    setSearchText(newSearchText)
    resetListPosition()
  }

  function toggleSortOrder() {
    setSortOrder((previous) => (previous === 'oldest-first' ? 'newest-first' : 'oldest-first'))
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

  function openDetail(financeDocument: FinanceDocument) {
    listScrollPosition.current = window.scrollY
    setSearchParams(
      { [OPENED_FINANCE_DOCUMENT_PARAMETER]: financeDocument.number },
      { state: { openedFromQueue: true } },
    )
  }

  const closeDetail = useCallback(() => {
    // Kalau detail dibuka dari daftar, kembali satu langkah (sama dengan tombol Back browser).
    // Kalau halaman dibuka langsung dengan ?doc=..., parameternya saja yang dihapus.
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

  function askToRun(action: FinanceAction, numbers: string[]) {
    setActionErrorMessage(null)
    setPendingAction({ action, numbers })
  }

  async function runPendingAction(reason: string) {
    if (!pendingAction) return

    setIsRunningAction(true)
    setActionErrorMessage(null)
    try {
      const results = await runFinanceAction(approval, pendingAction.action, pendingAction.numbers, reason)
      const processedNumbers = new Set(results.filter((result) => result.succeeded).map((result) => result.number))

      // Toast menyebut nomor tampilan, bukan kunci dokumennya.
      setLastOutcome({
        action: pendingAction.action,
        results: results.map((result) => ({ ...result, number: displayNumberOf(result.number) })),
      })
      setSelectedNumbers((previous) => previous.filter((number) => !processedNumbers.has(number)))
      if (openedDocument && processedNumbers.has(openedDocument.number)) closeDetail()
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
        <FinancePageHeading approval={approval} />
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
  const boardClassNames = ['approval-queue', 'ftr-queue', 'fin-queue']
  if (selectionBarIsShown) boardClassNames.push('has-selection-bar')
  if (detailIsShown) boardClassNames.push(detailReplacesList ? 'is-showing-detail-page' : 'is-showing-detail-drawer')

  return (
    <div className={boardClassNames.join(' ')}>
      {lastOutcome && <FinanceResultNotice approval={approval} outcome={lastOutcome} onDismiss={dismissOutcome} />}
      {pullToRefreshIsEnabled && (
        <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshingFromPull} />
      )}

      <div ref={listElement} hidden={detailReplacesList}>
        <FinanceQueueList
          approval={approval}
          backPath={backPath}
          heading={<FinancePageHeading approval={approval} queueSummary={{ documents, hasLoadedOnce }} />}
          totalCount={documentsOfTab.length}
          hasLoadedOnce={hasLoadedOnce}
          isLoading={isLoading}
          errorMessage={errorMessage}
          typeTab={typeTab}
          typeCounts={typeCounts}
          onChangeTypeTab={changeTypeTab}
          searchText={searchText}
          onChangeSearchText={changeSearchText}
          sortOrder={sortOrder}
          onToggleSortOrder={toggleSortOrder}
          matchingCount={visibleDocuments.length}
          shownDocuments={shownDocuments}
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
                shownCount={shownDocuments.length}
                matchingCount={visibleDocuments.length}
                totalCount={documentsOfTab.length}
                onShowMore={showMoreOnPhone}
              />
            ) : (
              <QueuePagination
                shortName={approval.documentName}
                pageNumber={pageNumber}
                pageCount={pageCount}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                matchingCount={visibleDocuments.length}
                totalCount={documentsOfTab.length}
                onChangePage={goToPage}
                onChangePageSize={changePageSize}
              />
            )
          }
        />
      </div>

      {selectionBarIsShown && (
        <FinanceSelectionActionBar
          approval={approval}
          selectedCount={selectedExistingNumbers.length}
          onChooseAction={(action) => askToRun(action, selectedExistingNumbers)}
        />
      )}

      {openedDocument && (
        <FinanceDocumentDetail
          key={openedDocument.number}
          approval={approval}
          document={openedDocument}
          presentation={isPhoneScreen ? 'page' : 'drawer'}
          isCoveredByDialog={pendingAction !== null}
          onRequestAction={(action) => askToRun(action, [openedDocument.number])}
          onClose={closeDetail}
        />
      )}

      {pendingAction && (
        <FinanceDecisionDialog
          approval={approval}
          action={pendingAction.action}
          numbers={pendingAction.numbers.map(displayNumberOf)}
          isRunning={isRunningAction}
          errorMessage={actionErrorMessage}
          onConfirm={runPendingAction}
          onClose={closeConfirmDialog}
        />
      )}
    </div>
  )
}
