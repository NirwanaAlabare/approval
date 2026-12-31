import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import { CalendarIcon, ChevronLeftIcon, SearchIcon, SortIcon } from '@/components/icons'
import { BackToModulesLink } from '@/features/approval/components/ApprovalQueueList'
import { formatDate, getWaitingDays, getWaitingSeverity } from '@/features/approval/formatters'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchGaDetail } from '../api/gaApi'
import { initialsOf, namaOf, posisiOf, rupiah } from '../formatters'
import type { Ga, GaDetail } from '../types'
import { FotoBukti } from './FotoBukti'

const STATUSES = { waiting: ['DITANDATANGANI'], approved: ['APPROVED', 'SELESAI'], cancelled: ['DITOLAK'] }
type Tab = keyof typeof STATUSES
const TABS: [Tab, string][] = [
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
  const [tab, setTab] = useState<Tab>('waiting')
  const [search, setSearch] = useState('')
  const [newestFirst, setNewestFirst] = useState(true)
  const [showHint, setShowHint] = useState(true)
  const [params, setParams] = useSearchParams()
  const pressTimer = useRef<number | undefined>(undefined)
  const longPressed = useRef(false)

  const all = rows ?? []
  const rowsOf = (key: Tab) => all.filter((row) => STATUSES[key].includes(row.status ?? ''))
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
      <BackToModulesLink />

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

      <label className="search-box queue-search">
        <SearchIcon size={18} />
        <input type="search" placeholder="Search name, form, card" aria-label="Search GA" value={search} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className="queue-sort-button" onClick={() => setNewestFirst(!newestFirst)} aria-label="Sort">
          <SortIcon size={16} />
        </button>
      </label>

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

function GaPageDetail({
  row,
  history,
  canAct,
  onAsk,
  onBack,
}: {
  row: Ga
  history: Ga[]
  canAct: boolean
  onAsk: (action: 'approve' | 'cancel') => void
  onBack: () => void
}) {
  const [items, setItems] = useState<GaDetail[] | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'detail' >('detail')

  useEffect(() => {
    fetchGaDetail(row.id)
      .then(setItems)
      .catch((failure) => setError(getReadableErrorMessage(failure)))
  }, [row.id])

  return (
    <div className={canAct ? 'gam has-bar' : 'gam'}>
      <button type="button" className="back-link" onClick={onBack}>
        <span>
          <ChevronLeftIcon size={14} />
        </span>
        Back
      </button>
      <section className="gam-panel" style={{ position: 'relative' }}>
              <div className="gam-head">
        <span className="gam-avatar">{initialsOf(row)}</span>
        <div>
          <b className="gam-name">{namaOf(row)}</b>
          {row.kartu && <span className="gam-kartu">{row.kartu}</span>}
          <small>
            {row.no_form} {isLate(row) && <span className="gam-late">Late · {getWaitingDays(row.tanggal)} days</span>}
          </small>
        </div>
       
      </div>
        <p>{row.tujuan}</p>
        <div className="gam-hero">
          <div>
            <small>Total amount</small>
            <b>{rupiah(row.total)}</b>
          </div>
          <div>
            <small>Items</small>
            <b>{items?.length ?? '–'}</b>
          </div>
        </div>
        <small className="gam-date">
          <CalendarIcon size={12} /> {formatDate(row.tanggal)} 
        </small>
      </section>

      <div className="gam-tabs">
        <button type="button" className={tab === 'detail' ? 'is-active' : ''} onClick={() => setTab('detail')}>
          GA Detail <span>{items?.length ?? 0}</span>
        </button>
        {/* <button type="button" className={tab === 'history' ? 'is-active' : ''} onClick={() => setTab('history')}>
          GA History <span>{history.length}</span>
        </button> */}
      </div>

      {error && <p className="alert alert-error">{error}</p>}

      <section className="gam-panel">
        <h2>{tab === 'detail' ? 'GA detail' : 'GA history'}</h2>
        {tab === 'detail'
          ? items?.map((item) => (
              <div key={item.id} className="gam-item">
                <b>{[item.gerbang_masuk, item.gerbang_keluar, item.alamat].filter(Boolean).join(' - ') || '-'}</b>
                <small>
                  {item.jenis} · Receipt {item.no_bukti ?? '-'}
                </small>
                {item.ada_foto && <FotoBukti detailId={item.id} />}
                <div className="gam-box">
                  <small>Total</small>
                  <b>{rupiah(item.biaya)}</b>
                </div>
              </div>
            ))
          : history.map((item) => (
              <div key={item.id} className="gam-item">
                <b>{item.no_form}</b>
                <small>
                  {formatDate(item.tanggal)} · {item.status}
                </small>
                <div className="gam-box">
                  <small>Total</small>
                  <b>{rupiah(item.total)}</b>
                </div>
              </div>
            ))}
      </section>

      {canAct && (
        <div className="gam-bar">
          <button type="button" className="gad-button is-cancel" onClick={() => onAsk('cancel')}>
            Cancel
          </button>
          <button type="button" className="gad-button is-approve" disabled={!items} onClick={() => onAsk('approve')}>
            Approve
          </button>
        </div>
      )}
    </div>
  )
}
