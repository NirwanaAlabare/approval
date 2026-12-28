/**
 * Setelah kata pencarian berubah sementara kotak cari menempel di bawah navbar (daftar sudah tergulung), halaman
 * digulung ke posisi kotak cari itu menempel pertama kali, supaya hasil pencarian langsung tampil di bawahnya.
 * Kalau daftar belum tergulung sejauh itu, tidak ada yang berubah.
 *
 *   onChange={(event) => { setSearchText(event.target.value); keepSearchResultsInView(searchBarElement.current) }}
 */
export function keepSearchResultsInView(searchBar: HTMLElement | null) {
  const elementAbove = searchBar?.previousElementSibling
  if (!searchBar || !elementAbove) return

  const barStyle = getComputedStyle(searchBar)
  const stickyTop = parseFloat(barStyle.top) || 0
  // Posisi kotak cari kalau tidak menempel: di bawah elemen di atasnya, berjarak margin keduanya yang menyatu.
  const gap = collapsedMargin(
    parseFloat(getComputedStyle(elementAbove).marginBottom) || 0,
    parseFloat(barStyle.marginTop) || 0,
  )
  const naturalTop = elementAbove.getBoundingClientRect().bottom + gap + window.scrollY
  const scrollWhereBarSticks = Math.max(0, naturalTop - stickyTop)
  if (window.scrollY > scrollWhereBarSticks) window.scrollTo({ top: scrollWhereBarSticks })
}

/** Margin bawah dan margin atas yang bersebelahan menyatu (aturan CSS margin collapsing). */
function collapsedMargin(first: number, second: number): number {
  if (first >= 0 && second >= 0) return Math.max(first, second)
  if (first < 0 && second < 0) return Math.min(first, second)
  return first + second
}
