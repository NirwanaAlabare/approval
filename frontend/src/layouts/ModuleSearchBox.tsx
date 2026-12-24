import { useRef } from 'react'

import { SearchIcon, XIcon } from '@/components/icons'

interface ModuleSearchBoxProperties {
  value: string
  onChange: (newValue: string) => void
  placeholder: string
  ariaLabel: string
}

/**
 * Kolom pencarian berbentuk pil putih di halaman Modules dan halaman grup modul (misalnya Finance).
 * Ikonnya menyala saat diketik; tombol X mengosongkan pencarian dan kursor tetap di kolom.
 */
export function ModuleSearchBox({ value, onChange, placeholder, ariaLabel }: ModuleSearchBoxProperties) {
  const searchInput = useRef<HTMLInputElement>(null)

  function clearSearch() {
    onChange('')
    searchInput.current?.focus()
  }

  return (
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
  )
}
