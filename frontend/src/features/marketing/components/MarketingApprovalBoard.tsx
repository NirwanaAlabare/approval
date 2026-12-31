import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { BackLink } from '@/components/BackLink'
import { ShieldIcon } from '@/components/icons'
import { PullToRefreshIndicator } from '@/components/PullToRefreshIndicator'
import { notifyApprovalQueueChanged, QueuePagination, QueueScrollFooter } from '@/features/approval'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { usePullToRefresh } from '@/lib/usePullToRefresh'

import { decideMarketingDocuments, fetchMarketingDocuments } from '../api/marketingApprovalApi'
import { useMarketingDocuments } from '../hooks/useMarketingDocuments'
import type { MarketingApprovalDefinition } from '../marketingApprovals'
import type {
  MarketingAction,
  MarketingDecisionOutcome,
  MarketingDocument,
  MarketingSortOrder,
  MarketingStatus,
} from '../types'
import { MarketingDecisionDialog } from './MarketingDecisionDialog'
import { MarketingDocumentDetail } from './MarketingDocumentDetail'
import { MarketingPageHeading } from './MarketingPageHeading'
import { MarketingQueueList, MarketingSelectionActionBar } from './MarketingQueueList'
import { MarketingResultNotice } from './MarketingResultNotice'

/** Sama dengan antrean Finance: pilihan jumlah baris per halaman dan tempat menyimpannya. */
const PAGE_SIZE_OPTIONS = [5, 10, 25, 50] as const
const PAGE_SIZE_STORAGE_KEY = 'approval-queue-page-size'
/** Mulai lebar ini isi kartu dokumen berjajar dalam satu baris. */
const WIDE_SCREEN_QUERY = '(min-width: 760px)'
/** HP tanpa halaman: sekian dokumen dulu, lalu bertambah sebanyak ini setiap daftar digulung sampai bawah. */
const PHONE_LIST_BATCH_SIZE = 20
/** Pencarian dijalankan sebentar setelah berhenti mengetik (dicari di backend, seperti NDS). */
const SEARCH_DELAY_MS = 300
/** Batas backend untuk satu permintaan; dipakai saat "Select all". */
const MAX_ROWS_PER_REQUEST = 1000

function readSavedPageSize(): number {
  const savedPageSize = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
  return PAGE_SIZE_OPTIONS.find((option) => option === savedPageSize) ?? PAGE_SIZE_OPTIONS[0]
}

/** Dokumen yang dipilih: id untuk backend, nomor untuk kotak konfirmasi (bisa dari halaman lain). */
interface SelectedDocument {
  id: number
  number: string
}

interface PendingAction {
  action: MarketingAction
  documents: SelectedDocument[]
}

interface MarketingApprovalBoardProperties {
  approval: MarketingApprovalDefinition
  /** Tujuan tombol Back (halaman grup Marketing). */
  backPath: string
}

/**
 * Halaman Costing Approval / BOM Approval dengan tampilan antrean Finance (tabel ringkas di layar lebar, kartu di HP,
 * panel detail, kotak konfirmasi, toast hasil), berisi data Approval Center NDS: tab status, pencarian dan urutan
 * di backend, halaman per halaman di tablet dan PC, bertambah sendiri saat digulung di HP.
 * Menu unlock (Costing Unlock / BOM Unlock) memakai halaman yang sama tanpa tab status: daftarnya request unlock
 * yang menunggu, dan aksinya hanya Unlock.
 */
export function MarketingApprovalBoard({ approval, backPath }: MarketingApprovalBoardProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const isWideScreen = useMatchesMediaQuery(WIDE_SCREEN_QUERY)
  const listElement = useRef<HTMLDivElement>(null)

  const [status, setStatus] = useState<MarketingStatus>('awaiting')
  const [searchText, setSearchText] = useState('')
  const [keyword, setKeyword] = useState('')
  const [sortOrder, setSortOrder] = useState<MarketingSortOrder>('newest-first')
  const [requestedPageNumber, setRequestedPageNumber] = useState(1)
  const [pageSize, setPageSize] = useState(readSavedPageSize)
  const [phoneShownCount, setPhoneShownCount] = useState(PHONE_LIST_BATCH_SIZE)
  const [knownPageCount, setKnownPageCount] = useState(1)

  const [selectedDocuments, setSelectedDocuments] = useState<SelectedDocument[]>([])
  const [isSelectingAll, setIsSelectingAll] = useState(false)
  /** Status dan pencarian saat "Select all" terakhir dijalankan. */
  const [selectedAllFor, setSelectedAllFor] = useState<string | null>(null)
  const [selectAllErrorMessage, setSelectAllErrorMessage] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [isRunningAction, setIsRunningAction] = useState(false)
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null)
  const [lastOutcome, setLastOutcome] = useState<MarketingDecisionOutcome | null>(null)

  // Halaman dibatasi ke jumlah halaman yang terakhir diketahui, misalnya setelah dokumen di halaman terakhir
  // di-approve; di HP selalu dari halaman 1 dengan jumlah baris yang bertambah.
  const pageNumber = Math.min(requestedPageNumber, knownPageCount)
  const { documentPage, loadedStatus, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload } =
    useMarketingDocuments(approval, {
      status,
      keyword,
      sortOrder,
      page: isPhoneScreen ? 1 : pageNumber,
      perPage: isPhoneScreen ? phoneShownCount : pageSize,
    })

  const matchingCount = documentPage?.totalRows ?? 0
  const pageCount = Math.max(1, Math.ceil(matchingCount / pageSize))
  if (documentPage && !isLoading && pageCount !== knownPageCount) setKnownPageCount(pageCount)

  // Pencarian dijalankan setelah berhenti mengetik.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setKeyword(searchText.trim())
      setRequestedPageNumber(1)
      setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
    }, SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [searchText])

  // Dokumen yang detailnya terbuka disimpan di alamat halaman (?costing=9), supaya tombol Back menutup detail.
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const openedId = Number(searchParams.get(approval.openedDocumentParameter)) || null
  const detailWasOpenedFromQueue = (location.state as { openedFromQueue?: boolean } | null)?.openedFromQueue === true
  const openedListDocument = documentPage?.documents.find((document) => document.id === openedId) ?? null

  // Di HP detail menggantikan daftar: posisi gulir daftar disimpan saat detail dibuka dan dikembalikan saat ditutup.
  const detailIsShown = openedId !== null
  const detailReplacesList = detailIsShown && isPhoneScreen
  const listScrollPosition = useRef(0)
  useLayoutEffect(() => {
    window.scrollTo(0, detailReplacesList ? 0 : listScrollPosition.current)
  }, [detailReplacesList])

  const shownDocuments = loadedStatus === status ? (documentPage?.documents ?? []) : []
  const hasLoadedStatus = loadedStatus === status
  // Approve / Return / Cancel hanya untuk Awaiting Approval; di menu unlock semua dokumen bisa di-unlock.
  const canSelect = approval.isUnlock || status === 'awaiting'
  // Jumlah dokumen tanpa pencarian.
  const totalCount = (approval.isUnlock ? documentPage?.requestTotal : documentPage?.statusTotals[status]) ?? 0
  const selectedIds = selectedDocuments.map((document) => document.id)
  const shownCount = shownDocuments.length
  // Kalau semua yang cocok tampil, dicek langsung; kalau tidak, dari "Select all" terakhir untuk pencarian ini.
  const allMatchingAreSelected =
    matchingCount > 0 &&
    (shownCount === matchingCount
      ? shownDocuments.every((document) => selectedIds.includes(document.id))
      : selectedAllFor === `${status}|${keyword}` && selectedDocuments.length >= matchingCount)

  function changeStatus(nextStatus: MarketingStatus) {
    setStatus(nextStatus)
    setRequestedPageNumber(1)
    setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
    // Pilihan hanya untuk Awaiting Approval.
    setSelectedDocuments([])
  }

  function toggleSelection(document: MarketingDocument) {
    setSelectedDocuments((previous) =>
      previous.some((selected) => selected.id === document.id)
        ? previous.filter((selected) => selected.id !== document.id)
        : [...previous, { id: document.id, number: document.number }],
    )
  }

  /** Tekan lama kartu: dokumen itu ikut dipilih (tidak dilepas kalau sudah terpilih). */
  function selectOne(document: MarketingDocument) {
    setSelectedDocuments((previous) =>
      previous.some((selected) => selected.id === document.id)
        ? previous
        : [...previous, { id: document.id, number: document.number }],
    )
  }

  /** Memilih semua dokumen yang cocok dengan pencarian, termasuk yang ada di halaman lain (diambil dari backend). */
  async function selectAllMatching() {
    setIsSelectingAll(true)
    setSelectAllErrorMessage(null)
    try {
      const allMatching = await fetchMarketingDocuments(approval, {
        status,
        keyword,
        sortOrder,
        page: 1,
        perPage: MAX_ROWS_PER_REQUEST,
      })
      setSelectedDocuments(allMatching.documents.map((document) => ({ id: document.id, number: document.number })))
      setSelectedAllFor(`${status}|${keyword}`)
    } catch (error) {
      setSelectAllErrorMessage(getReadableErrorMessage(error))
    } finally {
      setIsSelectingAll(false)
    }
  }

  function changeSearchText(nextSearchText: string) {
    setSearchText(nextSearchText)
  }

  function toggleSortOrder() {
    setSortOrder((previous) => (previous === 'newest-first' ? 'oldest-first' : 'newest-first'))
    setRequestedPageNumber(1)
    setPhoneShownCount(PHONE_LIST_BATCH_SIZE)
  }

  const showMoreOnPhone = useCallback(
    () => setPhoneShownCount((count) => Math.max(count, shownCount + PHONE_LIST_BATCH_SIZE)),
    [shownCount],
  )

  function goToPage(nextPageNumber: number) {
    setRequestedPageNumber(nextPageNumber)

    // Tombol halaman ada di bawah daftar; kalau awal daftar sudah tergulung ke atas, gulung kembali.
    const listTop = listElement.current?.getBoundingClientRect().top
    const navbarHeight = document.querySelector('.navbar')?.getBoundingClientRect().height ?? 64
    if (listTop !== undefined && listTop < navbarHeight) {
      window.scrollBy({ top: listTop - navbarHeight - 16, behavior: 'smooth' })
    }
  }

  function changePageSize(nextPageSize: number) {
    // Tetap di halaman yang memuat baris pertama yang sedang tampil.
    const firstRowIndex = (pageNumber - 1) * pageSize
    setPageSize(nextPageSize)
    setRequestedPageNumber(Math.floor(firstRowIndex / nextPageSize) + 1)
    localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(nextPageSize))
  }

  function openDetail(document: MarketingDocument) {
    listScrollPosition.current = window.scrollY
    setSearchParams({ [approval.openedDocumentParameter]: String(document.id) }, { state: { openedFromQueue: true } })
  }

  const closeDetail = useCallback(() => {
    // Kalau detail dibuka dari daftar, kembali satu langkah (sama dengan tombol Back browser).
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

  function askToRun(action: MarketingAction, documents: SelectedDocument[]) {
    setActionErrorMessage(null)
    setPendingAction({ action, documents })
  }

  async function runPendingAction(note: string) {
    if (!pendingAction) return
    if (!documentPage) {
      setActionErrorMessage('The list is not loaded yet. Try again in a moment.')
      return
    }

    setIsRunningAction(true)
    setActionErrorMessage(null)
    try {
      const results = await decideMarketingDocuments(approval, {
        ids: pendingAction.documents.map((document) => document.id),
        action: pendingAction.action,
        note,
        seenAt: documentPage.seenAt,
      })
      const processedIds = new Set(results.filter((result) => result.succeeded).map((result) => result.id))

      setLastOutcome({ action: pendingAction.action, results })
      setSelectedDocuments((previous) => previous.filter((document) => !processedIds.has(document.id)))
      if (openedId !== null && processedIds.has(openedId)) closeDetail()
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
        <MarketingPageHeading approval={approval} />
        <div className="queue-empty">
          <span className="queue-empty-icon is-danger">
            <ShieldIcon size={22} />
          </span>
          <b>You don't have access to this menu yet</b>
          Ask an admin to turn on the {approval.title} menu for you in User Role.
        </div>
      </section>
    )
  }

  const hasSelection = selectedDocuments.length > 0
  const selectionBarIsShown = hasSelection && !detailIsShown && canSelect

  // Sama dengan antrean Finance: kelas ini dipakai CSS supaya toast tidak menutupi tombol di bawah layar.
  const boardClassNames = ['approval-queue', 'mkt-queue']
  if (selectionBarIsShown) boardClassNames.push('has-selection-bar')
  if (detailIsShown) boardClassNames.push(detailReplacesList ? 'is-showing-detail-page' : 'is-showing-detail-drawer')

  return (
    <div className={boardClassNames.join(' ')}>
      {lastOutcome && <MarketingResultNotice approval={approval} outcome={lastOutcome} onDismiss={dismissOutcome} />}
      {pullToRefreshIsEnabled && (
        <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshingFromPull} />
      )}

      <div ref={listElement} hidden={detailReplacesList}>
        <MarketingQueueList
          approval={approval}
          backPath={backPath}
          heading={<MarketingPageHeading approval={approval} documentPage={documentPage} />}
          status={status}
          onChangeStatus={changeStatus}
          statusCounts={documentPage?.statusCounts ?? null}
          totalCount={totalCount}
          canSelect={canSelect}
          matchingCount={matchingCount}
          hasLoadedStatus={hasLoadedStatus}
          errorMessage={errorMessage ?? selectAllErrorMessage}
          searchText={searchText}
          onChangeSearchText={changeSearchText}
          sortOrder={sortOrder}
          onToggleSortOrder={toggleSortOrder}
          shownDocuments={shownDocuments}
          selectedIds={selectedIds}
          allMatchingAreSelected={allMatchingAreSelected}
          isSelectingAll={isSelectingAll}
          selectsWithCheckboxes={!isPhoneScreen}
          rowLayout={isWideScreen ? 'row' : 'stacked'}
          onToggleSelection={toggleSelection}
          onSelect={selectOne}
          onSelectAllMatching={selectAllMatching}
          onClearSelection={() => setSelectedDocuments([])}
          onOpen={openDetail}
          listFooter={
            isPhoneScreen ? (
              <QueueScrollFooter
                shortName={approval.documentName}
                shownCount={shownCount}
                matchingCount={matchingCount}
                totalCount={documentPage ? totalCount : matchingCount}
                onShowMore={showMoreOnPhone}
              />
            ) : (
              <QueuePagination
                shortName={approval.documentName}
                pageNumber={pageNumber}
                pageCount={pageCount}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                matchingCount={matchingCount}
                totalCount={documentPage ? totalCount : matchingCount}
                onChangePage={goToPage}
                onChangePageSize={changePageSize}
              />
            )
          }
        />
      </div>

      {selectionBarIsShown && (
        <MarketingSelectionActionBar
          approval={approval}
          selectedCount={selectedDocuments.length}
          onChooseAction={(action) => askToRun(action, selectedDocuments)}
        />
      )}

      {openedId !== null && (
        <MarketingDocumentDetail
          key={openedId}
          approval={approval}
          documentId={openedId}
          listDocument={openedListDocument}
          presentation={isPhoneScreen ? 'page' : 'drawer'}
          isCoveredByDialog={pendingAction !== null}
          onRequestAction={(action, document) => askToRun(action, [document])}
          onClose={closeDetail}
        />
      )}

      {pendingAction && (
        <MarketingDecisionDialog
          approval={approval}
          action={pendingAction.action}
          numbers={pendingAction.documents.map((document) => document.number)}
          isRunning={isRunningAction}
          errorMessage={actionErrorMessage}
          onConfirm={runPendingAction}
          onClose={closeConfirmDialog}
        />
      )}
    </div>
  )
}
