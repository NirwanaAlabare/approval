import { useState, type ComponentType, type CSSProperties, type PointerEvent } from 'react'
import { Link } from 'react-router'

import ndsMark from '@/assets/nds-mark.png'
import { CheckIcon, ChevronRightIcon } from '@/components/icons'
import { setPageTransitionDirection } from '@/lib/pageTransition'

import type { ModuleCounts } from './moduleGroups'

interface ModuleTileProperties {
  to: string
  icon: ComponentType<{ size?: number }>
  color: string
  tint: string
  title: string
  /** Pil kecil di bawah judul, misalnya "Second approval". */
  tag?: string
  /** Baris kecil di bawah judul: jumlah menu (kartu grup) atau keterangan menu (kotak menu). */
  subtitle: string
  /** null = angka masih dimuat (kerangka abu-abu berkilau); tidak diisi = menu tanpa angka (misalnya Settings). */
  counts?: ModuleCounts | null
  /** Urutan kotak di grid, untuk animasi muncul bergantian. */
  index: number
    /** Gambar watermark kartu; kalau kosong pakai nds-mark. */
  watermark?: string
}

/**
 * Satu kotak modul seperti aplikasi Android: ikon, label terlambat/baru di pojok, nama, bar porsi yang terlambat,
 * jumlah yang menunggu, dan panah buka. Saat disentuh muncul riak (ripple) dari titik sentuhan, lalu halaman
 * tujuan masuk dari kanan.
 * Selama angka dimuat bagian bawahnya berupa kerangka berkilau; kalau tidak ada yang menunggu tertulis "All done";
 * menu tanpa angka (misalnya Settings) bertuliskan "Open".
 * Dipakai kartu grup di halaman Modules dan kotak menu di halaman grup.
 */
export function ModuleTile({ to, icon: Icon, color, tint, title, tag, subtitle, counts, index, watermark }: ModuleTileProperties) {
  const [ripple, setRipple] = useState<{ x: number; y: number; id: number } | null>(null)
  const tileStyle = { '--module-color': color, '--module-tint': tint, '--tile-index': index } as CSSProperties
  const hasCounts = counts !== undefined
  const isLoading = counts === null
  const isDone = counts?.waiting === 0
  const tileClassName = ['module-card', isLoading && 'is-loading', isDone && 'is-done'].filter(Boolean).join(' ')

  function startRipple(event: PointerEvent<HTMLAnchorElement>) {
    const tileBox = event.currentTarget.getBoundingClientRect()
    setRipple({ x: event.clientX - tileBox.left, y: event.clientY - tileBox.top, id: event.timeStamp })
  }

  return (
    <Link
      to={to}
      className={tileClassName}
      style={tileStyle}
      aria-busy={isLoading || undefined}
      viewTransition
      onPointerDown={startRipple}
      onClick={() => setPageTransitionDirection('forward')}
    >
      <img className="module-card-watermark" src={watermark ?? ndsMark} alt="" />
      <span className="module-card-icon">
        <Icon size={22} />
      </span>

      <span className="module-card-badges">
        {counts && counts.late > 0 && <span className="module-card-late">{counts.late} late</span>}
        {counts && counts.newToday > 0 && (
          <span className="module-card-new">
            <i />
            {counts.newToday} new
          </span>
        )}
      </span>

      <b className="module-card-name">{title}</b>
      {tag && <span className="module-card-tag">{tag}</span>}
      <span className="module-card-sections">{subtitle}</span>
      <span className="module-card-footer">
        {isLoading && <span className="module-card-meter is-skeleton" aria-hidden="true" />}
        {counts && counts.waiting > 0 && (
          <span className="module-card-meter" aria-hidden="true">
            <i style={{ width: `${(counts.late / counts.waiting) * 100}%` }} />
          </span>
        )}
        <span className="module-card-waiting">
          {!hasCounts ? (
            'Open'
          ) : isLoading ? (
            <>
              <span className="module-card-skeleton is-number" aria-hidden="true" />
              <span className="module-card-skeleton is-word" aria-hidden="true" />
              <span className="visually-hidden">Loading</span>
            </>
          ) : isDone ? (
            <>
              <span className="module-card-done-icon" aria-hidden="true">
                <CheckIcon size={14} />
              </span>
              All done
            </>
          ) : (
            <>
              <b>{counts.waiting}</b> waiting
            </>
          )}
          <span className="module-card-open" aria-hidden="true">
            <ChevronRightIcon size={16} />
          </span>
        </span>
      </span>

      {ripple && (
        <span
          key={ripple.id}
          className="module-card-ripple"
          style={{ left: ripple.x, top: ripple.y }}
          onAnimationEnd={() => setRipple(null)}
          aria-hidden="true"
        />
      )}
    </Link>
  )
}
