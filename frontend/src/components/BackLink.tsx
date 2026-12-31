import { Link } from 'react-router'

import { setPageTransitionDirection } from '@/lib/pageTransition'

import { ArrowLeftIcon } from './icons'

/**
 * Tombol "Back" berbentuk pil putih dengan lingkaran panah, di atas halaman. Halaman tujuan masuk dari kiri
 * (animasi kembali seperti aplikasi Android).
 *
 * Barisnya menempel di bawah navbar saat halaman digulung, jadi Back selalu terlihat. Kalau halaman punya bar lain
 * yang menempel (kotak cari, tab detail), bar itu menutup baris ini begitu sampai di atas, dan Back pindah ke
 * bulatan di kiri bar itu (StickyBackLink).
 *
 *   <BackLink to="/modules/finance" />
 */
export function BackLink({ to }: { to: string }) {
  return (
    <div className="back-link-bar">
      <Link to={to} className="back-link" viewTransition onClick={() => setPageTransitionDirection('back')}>
        <span>
          <ArrowLeftIcon size={16} />
        </span>
        Back
      </Link>
    </div>
  )
}

/** Sama dengan BackLink, untuk Back yang menutup sesuatu (detail di HP), bukan pindah halaman. */
export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="back-link-bar">
      <button type="button" className="back-link" onClick={onClick}>
        <span>
          <ArrowLeftIcon size={16} />
        </span>
        Back
      </button>
    </div>
  )
}

/**
 * Bulatan panah kembali di kiri bar yang menempel (kotak cari antrean). Hanya terlihat saat bar itu menempel di
 * bawah navbar (class "is-stuck", lihat useStuckClass), yaitu saat tombol Back di atas halaman sudah tergulung.
 *
 *   <div ref={searchBar} className="queue-search-bar"><StickyBackLink to="/modules/finance" />...</div>
 */
export function StickyBackLink({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="sticky-back-button"
      aria-label="Back"
      title="Back"
      viewTransition
      onClick={() => setPageTransitionDirection('back')}
    >
      <span>
        <ArrowLeftIcon size={16} />
      </span>
    </Link>
  )
}

/** Sama dengan StickyBackLink, untuk Back yang menutup sesuatu (detail di HP), bukan pindah halaman. */
export function StickyBackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="sticky-back-button" aria-label="Back" title="Back" onClick={onClick}>
      <span>
        <ArrowLeftIcon size={16} />
      </span>
    </button>
  )
}
