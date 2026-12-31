import { useRef } from 'react'

import { StickyBackLink } from '@/components/BackLink'
import { SearchIcon, XIcon } from '@/components/icons'
import { useKeepStuckWhenChanged, useStuckClass } from '@/lib/useStuckClass'

interface ModuleSearchBoxProperties {
  value: string
  onChange: (newValue: string) => void
  placeholder: string
  ariaLabel: string
  /** Tujuan tombol Back kecil yang muncul di kiri saat kotak cari menempel; kosong = tanpa Back (halaman Modules). */
  backPath?: string
}

/**
 * Kolom pencarian berbentuk pil putih di halaman Modules dan halaman grup modul (misalnya Finance).
 * Ikonnya menyala saat diketik; tombol X mengosongkan pencarian dan kursor tetap di kolom. Saat halaman digulung,
 * kotak cari menempel di bawah navbar, dengan tombol Back kecil di kirinya kalau halamannya punya Back.
 */
export function ModuleSearchBox({ value, onChange, placeholder, ariaLabel, backPath }: ModuleSearchBoxProperties) {
  const searchInput = useRef<HTMLInputElement>(null)
  const searchBar = useRef<HTMLDivElement>(null)
  useStuckClass(searchBar)
  // Mengetik saat kotak cari menempel: kotak cari tetap menempel, banner grup tidak muncul lagi.
  useKeepStuckWhenChanged(searchBar, value)

  function clearSearch() {
    onChange('')
    searchInput.current?.focus()
  }

  return (
    <div ref={searchBar} className="sticky-search-bar">
      {backPath && <StickyBackLink to={backPath} />}
      <label className="search-box module-search">
        <span className="module-search-icon">
          <SearchIcon size={18} />
        </span>
        <input
          ref={searchInput}
          type="search"
          placeholder={placeholder}
          aria-label={ariaLabel}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {value && (
          <button type="button" className="module-search-clear" aria-label="Clear search" onClick={clearSearch}>
            <XIcon size={14} />
          </button>
        )}
      </label>
    </div>
  )
}
