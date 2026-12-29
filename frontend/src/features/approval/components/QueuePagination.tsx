import { useEffect, useRef } from 'react'

import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'

import { pluralize } from '../formatters'

interface QueuePaginationProperties {
  /** Singkatan dokumen di keterangan jumlah, misalnya "PVL" atau "Costing". Jamaknya cukup ditambah "s". */
  shortName: string
  /** Halaman yang sedang tampil, mulai dari 1. */
  pageNumber: number
  pageCount: number
  pageSize: number
  pageSizeOptions: readonly number[]
  /** Jumlah dokumen yang cocok dengan pencarian (yang dibagi ke halaman-halaman). */
  matchingCount: number
  /** Jumlah semua dokumen di antrean, untuk keterangan saat sedang mencari. */
  totalCount: number
  onChangePage: (pageNumber: number) => void
  onChangePageSize: (pageSize: number) => void
}

/**
 * Bagian bawah tabel antrean: "Showing 1–10 of 23 PVLs", pilihan jumlah baris per halaman,
 * dan tombol halaman. Kalau semua PVL muat di satu halaman, hanya keterangan jumlah yang tampil.
 */
export function QueuePagination({
  shortName,
  pageNumber,
  pageCount,
  pageSize,
  pageSizeOptions,
  matchingCount,
  totalCount,
  onChangePage,
  onChangePageSize,
}: QueuePaginationProperties) {
  const firstRowNumber = matchingCount === 0 ? 0 : (pageNumber - 1) * pageSize + 1
  const lastRowNumber = Math.min(pageNumber * pageSize, matchingCount)
  const isSearching = matchingCount !== totalCount
  const needsPaging = matchingCount > Math.min(...pageSizeOptions)

  return (
    <footer className="queue-footer">
      <span className="pagination-summary">
        {needsPaging ? (
          <>
            Showing <b>{firstRowNumber}–{lastRowNumber}</b> of{' '}
            {isSearching
              ? `${matchingCount} matching (${pluralize(totalCount, shortName)} in total)`
              : pluralize(totalCount, shortName)}
          </>
        ) : (
          <>
            Showing {matchingCount} of {pluralize(totalCount, shortName)}
          </>
        )}
      </span>

      {needsPaging && (
        <>
          <label className="page-size-picker">
            Rows per page
            <select value={pageSize} onChange={(event) => onChangePageSize(Number(event.target.value))}>
              {pageSizeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          {pageCount > 1 && (
            <nav className="pagination-pages" aria-label="Queue pages">
              <button
                type="button"
                className="page-button"
                onClick={() => onChangePage(pageNumber - 1)}
                disabled={pageNumber <= 1}
                aria-label="Previous page"
              >
                <ChevronLeftIcon size={16} />
              </button>
              {getPageNumbersToShow(pageNumber, pageCount).map((item, index) =>
                item === 'gap' ? (
                  <span key={`gap-${index}`} className="page-gap" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    className="page-button"
                    onClick={() => onChangePage(item)}
                    aria-current={item === pageNumber ? 'page' : undefined}
                    aria-label={`Page ${item}`}
                  >
                    {item}
                  </button>
                ),
              )}
              <button
                type="button"
                className="page-button"
                onClick={() => onChangePage(pageNumber + 1)}
                disabled={pageNumber >= pageCount}
                aria-label="Next page"
              >
                <ChevronRightIcon size={16} />
              </button>
            </nav>
          )}
        </>
      )}
    </footer>
  )
}

interface QueueScrollFooterProperties {
  /** Singkatan dokumen, misalnya "PVL" atau "Costing". */
  shortName: string
  /** Jumlah dokumen yang sudah tampil di daftar. */
  shownCount: number
  /** Jumlah dokumen yang cocok dengan pencarian. */
  matchingCount: number
  /** Jumlah semua dokumen di antrean, untuk keterangan saat sedang mencari. */
  totalCount: number
  onShowMore: () => void
}

/**
 * Bagian bawah daftar di HP (tanpa halaman, seperti aplikasi Android): saat daftar digulung mendekati bawah,
 * dokumen berikutnya otomatis ditambahkan. Setelah semua tampil, keterangan "All 11 PVLs shown".
 */
export function QueueScrollFooter({
  shortName,
  shownCount,
  matchingCount,
  totalCount,
  onShowMore,
}: QueueScrollFooterProperties) {
  const footerElement = useRef<HTMLElement>(null)
  const hasMore = shownCount < matchingCount

  useEffect(() => {
    const element = footerElement.current
    if (!element || !hasMore) return

    // Dipasang ulang setiap kali jumlah yang tampil bertambah: kalau bagian bawah masih terlihat
    // (layar tinggi, daftar pendek), dokumen berikutnya langsung ditambahkan lagi.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onShowMore()
      },
      { rootMargin: '0px 0px 320px 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasMore, shownCount, onShowMore])

  const isSearching = matchingCount !== totalCount

  return (
    <footer ref={footerElement} className="queue-scroll-footer">
      {hasMore ? (
        <>
          <span className="queue-scroll-spinner" aria-hidden="true" />
          Loading more {shortName}s…
        </>
      ) : isSearching ? (
        `All ${matchingCount} matching ${matchingCount === 1 ? shortName : `${shortName}s`} shown`
      ) : (
        `All ${pluralize(totalCount, shortName)} shown`
      )}
    </footer>
  )
}

/**
 * Nomor halaman yang ditampilkan: halaman pertama, terakhir, dan yang di sekitar halaman aktif.
 * Contoh 12 halaman, aktif 6: 1 … 5 6 7 … 12. Celah yang hanya menyembunyikan satu nomor
 * diganti nomornya langsung.
 */
function getPageNumbersToShow(pageNumber: number, pageCount: number): (number | 'gap')[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1)

  let windowStart = Math.max(2, Math.min(pageNumber - 1, pageCount - 4))
  let windowEnd = Math.min(pageCount - 1, Math.max(pageNumber + 1, 5))
  if (windowStart === 3) windowStart = 2
  if (windowEnd === pageCount - 2) windowEnd = pageCount - 1

  const items: (number | 'gap')[] = [1]
  if (windowStart > 2) items.push('gap')
  for (let number = windowStart; number <= windowEnd; number += 1) items.push(number)
  if (windowEnd < pageCount - 1) items.push('gap')
  items.push(pageCount)
  return items
}
