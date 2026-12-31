import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const STUCK_CLASS = 'is-stuck'

/**
 * Memberi class "is-stuck" pada elemen `position: sticky` selama elemen itu menempel (sudah digulung sampai batas
 * `top`-nya), dan melepasnya lagi saat kembali ke tempat asalnya. Dipakai bar yang menempel di bawah navbar untuk
 * memunculkan tombol Back kecil, karena tombol Back di atas halaman sudah tergulung hilang.
 *
 * Class dipasang langsung di elemen (bukan lewat state React), jadi menggulung tidak membuat daftar di halaman
 * dirender ulang. Elemen dibaca dari ref setiap kali, jadi tetap benar kalau elemennya diganti (misalnya detail
 * berpindah antara panel dan halaman penuh).
 *
 *   const toolbar = useRef<HTMLDivElement>(null)
 *   useStuckClass(toolbar)
 *   <div ref={toolbar} className="pvl-detail-toolbar">...</div>
 */
export function useStuckClass(element: RefObject<HTMLElement | null>) {
  useEffect(() => {
    let pendingFrame = 0

    function update() {
      pendingFrame = 0
      const target = element.current
      if (target) target.classList.toggle(STUCK_CLASS, isStuck(target))
    }

    function scheduleUpdate() {
      if (!pendingFrame) pendingFrame = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', scheduleUpdate, { passive: true })
    window.addEventListener('resize', scheduleUpdate)
    return () => {
      cancelAnimationFrame(pendingFrame)
      window.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
    }
  }, [element])
}

/**
 * Bar sticky (tab, kotak cari) tidak berpindah saat isinya diganti: tab lain dipilih atau teks cari berubah.
 * - Bar sedang menempel: halaman digulung ke tempat bar baru saja menempel, jadi bar tetap di bawah navbar dan isi
 *   baru tampil dari atasnya. Kepala halaman (banner navy) tidak muncul lagi.
 * - Bar belum menempel: letak gulungan dibiarkan seperti sebelumnya.
 * Isi baru yang lebih pendek (daftar kosong, tab Images) biasanya memendekkan halaman sehingga browser menggulung ke
 * atas sendiri. Karena itu induk bar diberi tinggi minimum secukupnya supaya letak tadi tetap bisa dipertahankan,
 * juga saat hasil baru datang belakangan dari server.
 *
 *   useStuckClass(toolbar)
 *   useKeepStuckWhenChanged(toolbar, activeTab)
 *   useKeepStuckWhenChanged(toolbar, searchText)
 */
export function useKeepStuckWhenChanged(element: RefObject<HTMLElement | null>, changeKey: unknown) {
  const previousKey = useRef(changeKey)
  // Letak gulungan sebelum isi diganti; saat layout effect berjalan browser mungkin sudah menggulung ke atas sendiri.
  const scrollYBeforeChange = useRef(0)

  useEffect(() => {
    function rememberScroll() {
      scrollYBeforeChange.current = window.scrollY
    }

    rememberScroll()
    window.addEventListener('scroll', rememberScroll, { passive: true })
    return () => window.removeEventListener('scroll', rememberScroll)
  }, [])

  // Layout effect: halaman sudah memakai isi baru tetapi belum digambar, jadi tidak ada lompatan yang terlihat.
  useLayoutEffect(() => {
    if (Object.is(previousKey.current, changeKey)) return
    previousKey.current = changeKey

    const target = element.current
    const top = target ? stuckTopOf(target) : null
    if (!target || top === null) return

    // Class "is-stuck" masih keadaan sebelum isi diganti: baru diperbarui setelah event scroll berikutnya.
    const wasStuck = target.classList.contains(STUCK_CLASS)
    const scrollWhereBarSticks = Math.max(0, naturalTopOf(target) - top)
    const wantedScroll = wasStuck ? scrollWhereBarSticks : Math.min(scrollYBeforeChange.current, scrollWhereBarSticks)
    keepPageLongEnough(target, wantedScroll)
    if (Math.abs(window.scrollY - wantedScroll) > 1) window.scrollTo({ top: wantedScroll, behavior: 'instant' })
  }, [element, changeKey])
}

/** Letak sisi atas elemen sticky di halaman seandainya tidak menempel. Sticky tidak mengubah letak elemen lain. */
function naturalTopOf(element: HTMLElement): number {
  const previousPosition = element.style.position
  element.style.position = 'static'
  const top = element.getBoundingClientRect().top + window.scrollY
  element.style.position = previousPosition
  return top
}

/**
 * Induk bar dibuat cukup tinggi supaya halaman bisa tetap digulung sejauh `scrollY`, walau isi barunya pendek.
 * Hanya setinggi yang perlu (tinggi minimum dari CSS tetap berlaku), jadi tidak menambah ruang kosong yang tidak perlu.
 */
function keepPageLongEnough(bar: HTMLElement, scrollY: number) {
  const container = bar.parentElement
  if (!container) return

  container.style.minHeight = ''
  const cssMinHeight = parseFloat(getComputedStyle(container).minHeight) || 0
  const containerTop = container.getBoundingClientRect().top + window.scrollY
  const neededHeight = Math.ceil(scrollY + window.innerHeight - containerTop) + 1
  if (neededHeight > cssMinHeight) container.style.minHeight = `${neededHeight}px`
}

/**
 * Menempel = elemen sticky yang sisi atasnya sudah sampai (atau melewati) batas `top`-nya. Elemen yang tidak tampil
 * (display: none, misalnya daftar di belakang detail di HP) tidak pernah menempel.
 *
 * Bar yang sudah menyentuh baris tombol Back yang menempel (.back-link-bar) juga dianggap menempel: sejak saat itu
 * bar menutupi baris Back, jadi bulatan Back di bar langsung muncul supaya selalu ada Back yang bisa ditekan.
 */
function isStuck(target: HTMLElement): boolean {
  const top = stuckTopOf(target)
  if (top === null) return false
  const targetTop = target.getBoundingClientRect().top
  if (targetTop <= top + 0.5) return true

  for (const backBar of document.querySelectorAll<HTMLElement>('.back-link-bar')) {
    const backBarTop = stuckTopOf(backBar)
    if (backBarTop === null) continue
    const backBarBox = backBar.getBoundingClientRect()
    if (backBarBox.top <= backBarTop + 0.5 && targetTop <= backBarBox.bottom + 0.5) return true
  }
  return false
}

/** Batas `top` elemen sticky yang sedang tampil, atau null kalau elemennya tidak sticky atau tidak tampil. */
function stuckTopOf(element: HTMLElement): number | null {
  if (element.getClientRects().length === 0) return null
  const style = getComputedStyle(element)
  if (style.position !== 'sticky') return null
  const top = parseFloat(style.top)
  return Number.isNaN(top) ? null : top
}
