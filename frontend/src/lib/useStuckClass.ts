import { useEffect, type RefObject } from 'react'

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

/** Menempel = elemen sticky yang sisi atasnya sudah sampai (atau melewati) batas `top`-nya. */
function isStuck(target: HTMLElement): boolean {
  const style = getComputedStyle(target)
  if (style.position !== 'sticky') return false
  const stickyTop = parseFloat(style.top)
  return !Number.isNaN(stickyTop) && target.getBoundingClientRect().top <= stickyTop + 0.5
}
