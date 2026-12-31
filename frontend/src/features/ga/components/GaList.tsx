import { useEffect, useState, useRef } from 'react'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'
import { useAuthentication } from '@/features/auth'
import { useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { approveGa, cancelGa, fetchGaList, fetchGaDetail, fetchGaFoto } from '../api/gaApi'
import { namaOf, initialsOf, posisiOf, rupiah, statusStyle } from '../formatters'
import { type Ga, type GaDetail } from '../types'
import { Link, useSearchParams } from 'react-router'
import { backPathForSection } from '@/layouts/moduleGroups'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon, SortIcon, XIcon } from '@/components/icons'
import { BackLink } from '@/components/BackLink'
import { formatDate, getWaitingDays, getWaitingSeverity } from '@/features/approval/formatters'
import { createPortal } from 'react-dom'
import './GaList.css'

type Action = 'approve' | 'cancel'

/** Mengurus data dan konfirmasi; tampilannya dipilih sesuai lebar layar. */
export function GaList() {
  const { isAdmin } = useAuthentication()
  const isDesktop = useMatchesMediaQuery('(min-width: 1024px)')
  const [rows, setRows] = useState<Ga[] | null>(null)
  const [error, setError] = useState('')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [pending, setPending] = useState<{ action: Action; targets: Ga[] } | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [actionError, setActionError] = useState('')
  const [reason, setReason] = useState('')
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null)

    useEffect(() => {
      if (!toast) return
      const timer = window.setTimeout(() => setToast(null), 4000)
      return () => window.clearTimeout(timer)
    }, [toast])

  const load = () =>
    fetchGaList()
      .then(setRows)
      .catch((failure) => setError(getReadableErrorMessage(failure)))

  useEffect(() => {
    load()
  }, [])

  function ask(action: Action, targets: Ga[]) {
    setActionError('')
    setPending({ action, targets })
    setReason('')
  }

  async function runPending() {
    if (!pending) return
    const { action, targets } = pending
    const label = action === 'approve' ? 'approve' : 'cancel'
    let success = 0
    setIsRunning(true)
    setActionError('')
    try {
      for (const row of targets) {
        if (action === 'approve') await approveGa(row.id)
        else await cancelGa(row.id, reason.trim())
        success++
      }
      setPending(null)
      setSelectedIds([])
      setToast({ ok: true, text: `Berhasil ${label} ${success} GA` })
    } catch (failure) {
      const message = getReadableErrorMessage(failure)
      setActionError(message)
      setPending({ action, targets: targets.slice(success) })
      setToast({ ok: false, text: `Gagal ${label} (${success} dari ${targets.length} berhasil): ${message}` })
    }
    await load()
    setIsRunning(false)
  }

  const View = isDesktop ? GaDesktop : GaMobile

  return (
    <>
      <View
        rows={rows}
        error={error}
        isAdmin={isAdmin}
        selectedIds={selectedIds}
        onSelect={setSelectedIds}
        onAsk={ask}
      />
{toast && (
  <div className={toast.ok ? 'ga-toast is-ok' : 'ga-toast is-error'} role="status" onClick={() => setToast(null)}>
    {toast.text}
  </div>
)}
      {pending && (
        <div className="dialog-backdrop" onMouseDown={() => !isRunning && setPending(null)}>
          <div className="dialog" role="alertdialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <h2>
              {pending.action === 'approve' ? 'Approve' : 'Cancel'} {pending.targets.length} GA?
            </h2>
            <ul className="dialog-list">
              {pending.targets.map((row) => (
                <li key={row.id}>
                  {row.no_form} · {namaOf(row)}
                </li>
              ))}
            </ul>
            {pending.action === 'cancel' && (
              <label style={{ display: 'block' }}>
                Alasan cancel (wajib)
                <textarea
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Tulis alasannya"
                  style={{ width: '100%', boxSizing: 'border-box', marginTop: 6, padding: 10, borderRadius: 10, font: 'inherit' }}
                />
              </label>
            )}
            {actionError && <p className="alert alert-error">{actionError}</p>}
            <div className="dialog-actions">
              <button type="button" className="button" disabled={isRunning} onClick={() => setPending(null)}>
                Go back
              </button>
              <button
                type="button"
                className={pending.action === 'approve' ? 'button button-approve' : 'button button-danger'}
                disabled={isRunning || (pending.action === 'cancel' && !reason.trim())}
                onClick={runPending}
              >
                {isRunning ? 'Processing...' : pending.action === 'approve' ? 'Yes, approve' : 'Yes, cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

type Tab = 'selected' | 'waiting' | 'cancelled' | 'approved'
const STATUSES = { waiting: ['DITANDATANGANI'], cancelled: ['DITOLAK'], approved: ['APPROVED', 'SELESAI'] }
const SEARCH_FIELDS = { all: 'Search By', no_form: 'No Form', nama: 'Name', tujuan: 'Purpose' }

interface GaDesktopProperties {
  rows: Ga[] | null
  error: string
  isAdmin: boolean
  selectedIds: number[]
  onSelect: (ids: number[]) => void
  onAsk: (action: 'approve' | 'cancel', targets: Ga[]) => void
}


export function GaDesktop({ rows, error, isAdmin, selectedIds, onSelect, onAsk }: GaDesktopProperties) {
  const [tab, setTab] = useState<Tab>('waiting')
  const [search, setSearch] = useState('')
  const [field, setField] = useState<keyof typeof SEARCH_FIELDS>('all')
  const [newestFirst, setNewestFirst] = useState(true)
  const [size, setSize] = useState(10)
  const [requestedPage, setPage] = useState(1)
  const [params, setParams] = useSearchParams()

  const all = rows ?? []
  const waiting = all.filter((row) => STATUSES.waiting.includes(row.status ?? ''))
  const selected = isAdmin ? waiting.filter((row) => selectedIds.includes(row.id)) : []
  const rowsOf = (key: Tab) => (key === 'selected' ? selected : all.filter((row) => STATUSES[key].includes(row.status ?? '')))

  const words = search.trim().toLowerCase()
  const matches = rowsOf(tab).filter((row) =>
    (field === 'all' ? [row.no_form, row.nama, row.kartu, row.tujuan] : [row[field]]).join(' ').toLowerCase().includes(words),
  )
  // Backend mengirim yang terbaru lebih dulu.
  if (!newestFirst) matches.reverse()
  const pageCount = Math.max(1, Math.ceil(matches.length / size))
  const page = Math.min(requestedPage, pageCount)
  const shown = matches.slice((page - 1) * size, page * size)
  const opened = all.find((row) => String(row.id) === params.get('id'))

  const selectable = isAdmin ? shown.filter((row) => STATUSES.waiting.includes(row.status ?? '')) : []
  const allChecked = selectable.length > 0 && selectable.every((row) => selectedIds.includes(row.id))
  const toggle = (id: number) =>
    onSelect(selectedIds.includes(id) ? selectedIds.filter((other) => other !== id) : [...selectedIds, id])
  const toggleAll = () => {
    const ids = selectable.map((row) => row.id)
    onSelect(allChecked ? selectedIds.filter((id) => !ids.includes(id)) : [...new Set([...selectedIds, ...ids])])
  }

  return (
    <>
      <BackLink to={backPathForSection('/ga')} />
      <section className="gad">
        <h1>Approval GA</h1>

        <div className="gad-toolbar">
          <select aria-label="Search by" value={field} onChange={(event) => setField(event.target.value as keyof typeof SEARCH_FIELDS)}>
            {Object.entries(SEARCH_FIELDS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <label className="gad-search">
            <SearchIcon size={16} />
            <input
              type="search"
              placeholder="Search"
              aria-label="Search GA"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </label>
          <button type="button" className="gad-sort" onClick={() => setNewestFirst(!newestFirst)}>
            <SortIcon size={16} />
            {newestFirst ? 'Newest first' : 'Oldest first'}
          </button>
          {isAdmin && (
            <div className="gad-actions">
              <button type="button" className="gad-button is-cancel" disabled={!selected.length} onClick={() => onAsk('cancel', selected)}>
                Cancel
              </button>
              <button type="button" className="gad-button is-approve" disabled={!selected.length} onClick={() => onAsk('approve', selected)}>
                Approve
              </button>
            </div>
          )}
        </div>

        <div className="gad-tabs">
          {(
            [
              ['selected', 'Selected'],
              ['waiting', 'Awaiting Approval'],
              ['cancelled', 'Cancelled'],
              ['approved', 'Approved'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`is-${key}${tab === key ? ' is-active' : ''}`}
              onClick={() => {
                setTab(key)
                setPage(1)
              }}
            >
              {label} <span>{rowsOf(key).length}</span>
            </button>
          ))}
        </div>

        {error && <p className="alert alert-error">{error}</p>}

        <div className="gad-scroll">
          <table className="gad-table">
            <thead>
              <tr>
                <th>
                  <input type="checkbox" aria-label="Select all" checked={allChecked} disabled={!selectable.length} onChange={toggleAll} />
                </th>
                <th>No</th>
                <th>Date</th>
                <th>No Form</th>
                <th>Name</th>
                <th>Purpose</th>
                <th>Status</th>
                <th>Total</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row, index) => (
                <tr key={row.id}>
                  <td>
                    {selectable.includes(row) && (
                      <input type="checkbox" aria-label={`Select ${row.no_form}`} checked={selectedIds.includes(row.id)} onChange={() => toggle(row.id)} />
                    )}
                  </td>
                  <td>{(page - 1) * size + index + 1}</td>
                  <td>
                    <span className={row.status === 'DITANDATANGANI' && getWaitingSeverity(row.tanggal) === 'overdue' ? 'gad-date is-late' : 'gad-date'}>
                      {formatDate(row.tanggal)}
                    </span>
                  </td>
                  <td>{row.no_form}</td>
                  <td>
                    <b>{namaOf(row)}</b>
                    {row.kartu && <small className="gad-kartu">{row.kartu}</small>}
                  </td>
                  <td>{row.tujuan}</td>
                  <td>
                    <span style={statusStyle(row)}>{posisiOf(row)}</span>
                  </td>
                  <td>{rupiah(row.total)}</td>
                  <td>
                    <button type="button" className="gad-info" aria-label={`Detail ${row.no_form}`} onClick={() => setParams({ id: String(row.id) })}>
                      i
                    </button>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={9}>{rows === null ? 'Loading…' : 'No data.'}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="gad-footer">
          <label>
            Items per page{' '}
            <select
              value={size}
              onChange={(event) => {
                setSize(Number(event.target.value))
                setPage(1)
              }}
            >
              {[10, 25, 50].map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <span>
            {matches.length ? (page - 1) * size + 1 : 0}–{Math.min(page * size, matches.length)} of {matches.length}
          </span>
          <nav aria-label="GA pages">
            <button type="button" className="page-button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
              <ChevronLeftIcon size={16} />
            </button>
            <span>
              {page} / {pageCount}
            </span>
            <button type="button" className="page-button" disabled={page >= pageCount} onClick={() => setPage(page + 1)} aria-label="Next page">
              <ChevronRightIcon size={16} />
            </button>
          </nav>
        </footer>
      </section>

      {opened && (
        <GaModal
          key={opened.id}
          row={opened}
          history={all.filter((row) => row.enroll_id === opened.enroll_id && row.id !== opened.id)}
          canAct={isAdmin && opened.status === 'DITANDATANGANI'}
          onAsk={(action) => onAsk(action, [opened])}
          onClose={() => setParams({})}
        />
      )}
    </>
  )
}

function GaModal({
  row,
  history,
  canAct,
  onAsk,
  onClose,
}: {
  row: Ga
  history: Ga[]
  canAct: boolean
  onAsk: (action: 'approve' | 'cancel') => void
  onClose: () => void
}) {
  const [items, setItems] = useState<GaDetail[] | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'detail' >('detail')
  const [requestedPage, setPage] = useState(1)
  const [size, setSize] = useState(10)
  const count = (tab === 'detail' ? items?.length : history.length) ?? 0
  const pageCount = Math.max(1, Math.ceil(count / size))
  const page = Math.min(requestedPage, pageCount)
  const slice: [number, number] = [(page - 1) * size, page * size]
  const isLate = row.status === 'DITANDATANGANI' && getWaitingSeverity(row.tanggal) === 'overdue'

  useEffect(() => {
    fetchGaDetail(row.id)
      .then(setItems)
      .catch((failure) => setError(getReadableErrorMessage(failure)))
  }, [row.id])

  return (
    <div className="gad-backdrop" onMouseDown={onClose}>
      <div className="gad-modal" role="dialog" aria-modal="true" aria-label={`Detail ${row.no_form}`} onMouseDown={(event) => event.stopPropagation()}>
        {isLate && <span className="gad-late">Late · {getWaitingDays(row.tanggal)} days</span>}
        <header>
          <span className="gad-avatar">{initialsOf(row)}</span>
          <div>
            <small>{row.no_form}</small>
            <h2>{namaOf(row)}</h2>
            <small>{row.kartu ?? row.status}</small>
          </div>
          <div className="gad-total">
            <small>Total amount</small>
            <b>{rupiah(row.total)}</b>
          </div>
          <button type="button" className="gad-close" onClick={onClose} aria-label="Close">
            <XIcon size={16} />
          </button>
        </header>
        <div className="gad-purpose">
          <span>{row.tujuan}</span>
          <span>
            <CalendarIcon size={14} /> {formatDate(row.tanggal)}
          </span>
        </div>

        <div className="gad-modal-tabs">
          <button type="button" className={tab === 'detail' ? 'is-active' : ''} onClick={() => {
            setTab('detail')
            setPage(1)
          }}>
            GA Detail
          </button>
          {/* <button type="button" className={tab === 'history' ? 'is-active' : ''} onClick={() => {
            setTab('history')
            setPage(1)
          }}>
            GA History ({history.length})
          </button> */}
        </div>

        <div className="gad-modal-body">
          {error && <p className="alert alert-error">{error}</p>}
          <table className="gad-table">
            <thead>
              <tr>
                <th>{tab === 'detail' ? 'Type' : 'Date'}</th>
                <th>{tab === 'detail' ? 'Route / address' : 'No Form'}</th>
                {/* <th>{tab === 'detail' ? 'Receipt no.' : 'Status'}</th> */}
                {tab === 'detail' && <th>Foto</th>}
                 {/* <th>Status</th> */}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {tab === 'detail'
                ? items?.slice(...slice).map((item) => (
                    <tr key={item.id}>
                      <td>{item.jenis}</td>
                      <td>{[item.gerbang_masuk, item.gerbang_keluar, item.alamat].filter(Boolean).join(' - ')}</td>
                      {/* <td>{item.no_bukti ?? '-'}</td> */}
                      <td>{item.ada_foto ? <FotoBukti detailId={item.id} /> : '-'}</td>
                       {/* <span>{posisiOf(row)}</span> */}
                      <td>{rupiah(item.biaya)}</td>
                      
                    </tr>
                  ))
                : history.slice(...slice).map((item) => (
                    <tr key={item.id}>
                      <td>{formatDate(item.tanggal)}</td>
                      <td>{item.no_form}</td>
                      <td>{item.status}</td>
                      <td>{rupiah(item.total)}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>

        <footer>
          <label>
            Items per page{' '}
            <select
              value={size}
              onChange={(event) => {
                setSize(Number(event.target.value))
                setPage(1)
              }}
            >
              {[10, 25, 50].map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <span>
            {count ? slice[0] + 1 : 0}–{Math.min(slice[1], count)} of {count}
          </span>
          <nav className="gad-pages" aria-label="Detail pages">
            {Array.from({ length: pageCount }, (_, index) => (
              <button key={index} type="button" className={page === index + 1 ? 'is-active' : ''} onClick={() => setPage(index + 1)}>
                {index + 1}
              </button>
            ))}
          </nav>
          {canAct && (
            <>
              <button type="button" className="gad-button is-cancel" onClick={() => onAsk('cancel')}>
                Cancel
              </button>
              <button type="button" className="gad-button is-approve" disabled={!items} onClick={() => onAsk('approve')}>
                Approve
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}

const MOBILE_STATUSES = { waiting: ['DITANDATANGANI'], approved: ['APPROVED', 'SELESAI'], cancelled: ['DITOLAK'] }
type MobileTab = keyof typeof MOBILE_STATUSES
const TABS: [MobileTab, string][] = [
  ['waiting', 'Waiting'],
  ['approved', 'Approved'],
  ['cancelled', 'Cancelled'],
]

interface GaMobileProperties {
  rows: Ga[] | null
  error: string
  isAdmin: boolean
  selectedIds: number[]
  onSelect: (ids: number[]) => void
  onAsk: (action: 'approve' | 'cancel', targets: Ga[]) => void
}

const isLate = (row: Ga) => row.status === 'DITANDATANGANI' && getWaitingSeverity(row.tanggal) === 'overdue'
const badgeStyle = (row: Ga): React.CSSProperties => {
  const [color, background] =
    row.status === 'DITOLAK'
      ? ['#b91c1c', '#fee2e2'] // merah: dibatalkan
      : row.posisi
        ? ['#b45309', '#fef3c7'] // oranye: masih menunggu
        : ['#15803d', '#dcfce7'] // hijau: selesai

  return {
    position: 'absolute',
    top: 12,
    right: 12,
    padding: '3px 10px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 600,
    color,
    background,
  }
}

export function GaMobile({ rows, error, isAdmin, selectedIds, onSelect, onAsk }: GaMobileProperties) {
  const [tab, setTab] = useState<MobileTab>('waiting')
  const [search, setSearch] = useState('')
  const [newestFirst, setNewestFirst] = useState(true)
  const [showHint, setShowHint] = useState(true)
  const [params, setParams] = useSearchParams()
  const pressTimer = useRef<number | undefined>(undefined)
  const longPressed = useRef(false)

  const all = rows ?? []
  const rowsOf = (key: MobileTab) => all.filter((row) => MOBILE_STATUSES[key].includes(row.status ?? ''))
  const words = search.trim().toLowerCase()
  const matches = rowsOf(tab).filter((row) => [row.no_form, row.nama, row.kartu, row.tujuan].join(' ').toLowerCase().includes(words))
  // Backend mengirim yang terbaru lebih dulu.
  if (!newestFirst) matches.reverse()
  const canSelect = isAdmin && tab === 'waiting'
  const selected = canSelect ? rowsOf('waiting').filter((row) => selectedIds.includes(row.id)) : []
  const opened = all.find((row) => String(row.id) === params.get('id'))

  const toggle = (id: number) =>
    onSelect(selectedIds.includes(id) ? selectedIds.filter((other) => other !== id) : [...selectedIds, id])

  // Tekan lama kartu untuk mulai memilih beberapa data.
  const startPress = (id: number) => {
    longPressed.current = false
    if (!canSelect) return
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true
      if (!selectedIds.includes(id)) onSelect([...selectedIds, id])
    }, 450)
  }
  const cancelPress = () => window.clearTimeout(pressTimer.current)
  const tap = (id: number) => {
    if (longPressed.current) return
    if (selected.length) toggle(id)
    else setParams({ id: String(id) })
  }
  const stickyRef = useRef<HTMLDivElement>(null)
  const [isStuck, setIsStuck] = useState(false)

  useEffect(() => {
    const check = () => {
      const el = stickyRef.current
      if (!el) return
      const top = parseFloat(getComputedStyle(el).top) || 0
      setIsStuck(el.getBoundingClientRect().top <= top + 1)
    }
    check()
    // capture: true supaya scroll di container dalam layout juga terbaca
    window.addEventListener('scroll', check, true)
    return () => window.removeEventListener('scroll', check, true)
  }, [opened?.id])
  if (opened) {
    return (
      <GaPageDetail
        key={opened.id}
        row={opened}
        history={all.filter((row) => row.enroll_id === opened.enroll_id && row.id !== opened.id)}
        canAct={isAdmin && opened.status === 'DITANDATANGANI'}
        onAsk={(action) => onAsk(action, [opened])}
        onBack={() => setParams({})}
      />
    )
  }

  return (
    <div className={selected.length ? 'gam has-bar' : 'gam'}>
      <BackLink to={backPathForSection('/ga')} />

      <section className="page-hero is-phone">
        <div>
          <h1>Approval GA</h1>
          <div className="hero-chips">
            <span className="hero-chip">
              <b>{rowsOf('waiting').length}</b> awaiting
            </span>
            <span className="hero-chip">
              <b>{rowsOf('cancelled').length}</b> cancelled
            </span>
            {all.some((row) => row.posisi === 'Topup') && (
              <span className="hero-chip is-alert">
                <b>{all.filter((row) => row.posisi === 'Topup').length}</b> waiting topup
              </span>
            )}
            {rowsOf('waiting').length > 0 && (
              <span className="hero-chip is-alert">
                Oldest <b>{Math.max(...rowsOf('waiting').map((row) => getWaitingDays(row.tanggal) ?? 0))} days</b>
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="gam-tabs is-boxed">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? 'is-active' : ''}
            onClick={() => {
              setTab(key)
              onSelect([])
            }}
          >
            {label} <span>{rowsOf(key).length}</span>
          </button>
        ))}
      </div>

      <div className="gam-sticky" ref={stickyRef}>
        {isStuck && (
          <Link
  className={isStuck ? 'gam-back is-show' : 'gam-back'}
  to={backPathForSection('/ga')}
  aria-label="Back"
  aria-hidden={!isStuck}
  tabIndex={isStuck ? 0 : -1}
>
  <ChevronLeftIcon size={16} />
</Link>
        )}
        <label className="search-box queue-search">
          <SearchIcon size={18} />
          <input type="search" placeholder="Search name, form, card" aria-label="Search GA" value={search} onChange={(event) => setSearch(event.target.value)} />
          <button type="button" className="queue-sort-button" onClick={() => setNewestFirst(!newestFirst)} aria-label="Sort">
            <SortIcon size={16} />
          </button>
        </label>
  </div>


      <div className="queue-summary">
        <span>
          <b>{matches.length}</b> GA {tab}
        </span>
        <button type="button" className="queue-sort-label" onClick={() => setNewestFirst(!newestFirst)}>
          {newestFirst ? 'Newest first' : 'Oldest first'}
        </button>
      </div>

      {canSelect && showHint && matches.length > 0 && !selected.length && (
        <div className="long-press-hint">
          Press and hold a card to select multiple
          <button type="button" onClick={() => setShowHint(false)}>
            Got it
          </button>
        </div>
      )}

      {error && <p className="alert alert-error">{error}</p>}
      {!matches.length && !error && <p className="gam-empty">{rows === null ? 'Loading…' : 'No data.'}</p>}

      <ul className="gam-list">
        {matches.map((row) => (
          <li
            key={row.id}
            style={{ position: 'relative' }}
            className={`gam-card${isLate(row) ? ' is-late' : ''}${selectedIds.includes(row.id) && canSelect ? ' is-selected' : ''}`}
            onPointerDown={() => startPress(row.id)}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onContextMenu={(event) => event.preventDefault()}
            onClick={() => tap(row.id)}
          >
            <div className="gam-head">
              <span className="gam-avatar">{initialsOf(row)}</span>
              <div>
                <button type="button" className="gam-name">
                  {namaOf(row)}
                </button>
                {row.kartu && <span className="gam-kartu">{row.kartu}</span>}
                <small>{row.no_form}</small>
              </div>
             <span style={badgeStyle(row)}>{posisiOf(row)}</span>
            {isLate(row) && <span className="gam-late">Late · {getWaitingDays(row.tanggal)}d</span>}
            </div>
            {row.tujuan && <p>{row.tujuan}</p>}
            <div className="gam-box">
              <div>
                <small>Total amount</small>
                <b>{rupiah(row.total)}</b>
              </div>
              <span>
                <CalendarIcon size={12} /> {formatDate(row.tanggal)}
              </span>
            </div>
          </li>
        ))}
      </ul>

      {selected.length > 0 && (
        <div className="gam-bar">
          <button type="button" className="gam-clear" onClick={() => onSelect([])}>
            {selected.length} selected ✕
          </button>
          <button type="button" className="gad-button is-cancel" onClick={() => onAsk('cancel', selected)}>
            Cancel
          </button>
          <button type="button" className="gad-button is-approve" onClick={() => onAsk('approve', selected)}>
            Approve
          </button>
        </div>
      )}
    </div>
  )
}

function GaPageDetail({ row, canAct, onAsk, onBack }: {
  row: Ga
  history: Ga[]
  canAct: boolean
  onAsk: (action: 'approve' | 'cancel') => void
  onBack: () => void
}) {
  const [items, setItems] = useState<GaDetail[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchGaDetail(row.id)
      .then(setItems)
      .catch((failure) => setError(getReadableErrorMessage(failure)))
  }, [row.id])

  return (
    <div className={canAct ? 'gam has-bar' : 'gam'}>
      <button type="button" className="back-link" onClick={onBack}>
        <span><ChevronLeftIcon size={14} /></span>
        Back
      </button>

      <section className="gd-hero">
        <div className="gd-top">
          <span className="gd-avatar">{initialsOf(row)}</span>
          <div>
            <b>{ row.no_form}</b>
            <div>
              <span className="gd-chip">{posisiOf(row)}</span>
              {isLate(row) && <span className="gd-chip is-late">Late · {getWaitingDays(row.tanggal)} days</span>}
            </div>
          </div>
        </div>
        <p>{namaOf(row)}</p>
        <div className="gd-box">
          <div>
            <small>Total amount</small>
            <b>{rupiah(row.total)}</b>
          </div>
          <div>
            <small>Items</small>
            <b>{items?.length ?? '–'}</b>
          </div>
        </div>
        <div className="gd-row">
          <span><CalendarIcon size={12} /> {formatDate(row.tanggal)}</span>
          
        </div>
        <div className="gd-row">
          <span>{row.tujuan}</span>
          <span>{row.kartu}</span>
        </div>
      </section>
      {row.posisi === 'Topup' && (
        <p className="gd-notice">Sudah terverifikasi, menunggu topup.</p>
      )}

      <h2 className="gd-title">Rincian <span>{items?.length ?? 0}</span></h2>
      {error && <p className="alert alert-error">{error}</p>}
      {!items && !error && <p className="gam-empty">Loading…</p>}

      {items?.map((item) => (
        <article key={item.id} className="gd-item">
          {/* <small>No. perjalanan: {row.no_perjalanan ?? '-'}</small> */}
          <span>Jenis : {item.jenis ?? '-'}</span>
          {/* <b>{item.jenis ?? '-'}</b> */}
          <small>{[item.gerbang_masuk, item.gerbang_keluar].filter(Boolean).join(' → ')}</small>
          {item.alamat && <small>{item.alamat}</small>}
          {item.no_bukti && <small>No. bukti {item.no_bukti}</small>}
          {item.ada_foto && <GaFoto detailId={item.id} />}
          <div className="gd-total">
            <span>Total</span>
            <b>{rupiah(item.biaya)}</b>
          </div>
        </article>
      ))}

      {canAct && (
        <div className="gam-bar">
          <button type="button" className="gad-button is-cancel" onClick={() => onAsk('cancel')}>Cancel</button>
          <button type="button" className="gad-button is-approve" disabled={!items} onClick={() => onAsk('approve')}>Approve</button>
        </div>
      )}
    </div>
  )
}

function GaFoto({ detailId }: { detailId: number }) {
  const [url, setUrl] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let objectUrl = ''
    let active = true
    fetchGaFoto(detailId)
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => setFailed(true))
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [detailId])

  if (failed) return <small>Foto tidak bisa dimuat</small>
  if (!url) return <small>Memuat foto…</small>

  return (
    <>
      <img className="gd-foto" src={url} alt="Foto bukti" onClick={() => setIsOpen(true)} />
      {isOpen &&
        createPortal(
          <div className="gd-zoom" onClick={() => setIsOpen(false)}>
            <img src={url} alt="Foto bukti" />
          </div>,
          document.body,
        )}
    </>
  )
}
export function FotoBukti({ detailId }: { detailId: number }) {
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // bebaskan memori saat foto ditutup
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )

  const open = async () => {
    setLoading(true)
    setError('')
    try {
      setUrl(URL.createObjectURL(await fetchGaFoto(detailId)))
    } catch (failure) {
      setError(getReadableErrorMessage(failure))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button type="button" onClick={open} disabled={loading}>
        {loading ? 'Memuat...' : 'Lihat foto'}
      </button>
      {error && <small className="muted">{error}</small>}
      {url &&
        createPortal(
          <div
            role="dialog"
            aria-label="Foto bukti"
            onClick={() => setUrl('')}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: 'rgba(0,0,0,.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
            }}
          >
            <img src={url} alt="Foto bukti" style={{ maxWidth: '100%', maxHeight: '100%' }} />
          </div>,
          document.body,
        )}
    </>
  )
}
