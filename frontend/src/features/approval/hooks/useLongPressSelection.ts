import { useRef, type MouseEvent, type PointerEvent } from 'react'

/** Lama menekan kartu sebelum kartu itu terpilih. */
const LONG_PRESS_DELAY_MS = 450
/** Kalau jari bergeser lebih jauh dari ini, pengguna sedang menggulung, bukan menekan lama. */
const LONG_PRESS_MOVE_TOLERANCE_PX = 8

/**
 * Memilih dokumen dengan menekan lama kartunya (layar sentuh, HP). Dengan mouse tidak dipakai: di sana ada kotak
 * centang. Pasang pressHandlers(key) di kartunya, panggil clickFollowsLongPress() di awal klik kartu (klik yang
 * menyusul tekan lama diabaikan), dan clickCheckbox di klik kotak centangnya.
 */
export function useLongPressSelection<Key>(onLongPress: (key: Key) => void) {
  const pressTimer = useRef<number | undefined>(undefined)
  const pressStartPoint = useRef<{ x: number; y: number } | null>(null)
  // Setelah tekan lama, "klik" yang menyusul saat jari diangkat tidak boleh membuka detail.
  const longPressJustHappened = useRef(false)

  function startPress(event: PointerEvent, key: Key) {
    longPressJustHappened.current = false
    if (event.pointerType === 'mouse') return

    pressStartPoint.current = { x: event.clientX, y: event.clientY }
    window.clearTimeout(pressTimer.current)
    pressTimer.current = window.setTimeout(() => {
      pressStartPoint.current = null
      longPressJustHappened.current = true
      onLongPress(key)
      navigator.vibrate?.(20)
    }, LONG_PRESS_DELAY_MS)
  }

  function cancelPress() {
    window.clearTimeout(pressTimer.current)
    pressStartPoint.current = null
  }

  function cancelPressIfMoved(event: PointerEvent) {
    const startPoint = pressStartPoint.current
    if (!startPoint) return
    const distance = Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y)
    if (distance > LONG_PRESS_MOVE_TOLERANCE_PX) cancelPress()
  }

  /** true (sekali saja) kalau klik ini menyusul tekan lama, jadi harus diabaikan. */
  function clickFollowsLongPress(): boolean {
    if (!longPressJustHappened.current) return false
    longPressJustHappened.current = false
    return true
  }

  /** Klik di kotak centang hanya mencentang, tidak membuka detail. */
  function clickCheckbox(event: MouseEvent) {
    event.stopPropagation()
    // Tekan lama di kotak ini sudah memilih dokumennya; jangan langsung dilepas lagi.
    if (clickFollowsLongPress()) event.preventDefault()
  }

  /** Penangan pointer untuk kartu dokumen dengan kunci itu. */
  function pressHandlers(key: Key) {
    return {
      onPointerDown: (event: PointerEvent) => startPress(event, key),
      onPointerMove: cancelPressIfMoved,
      onPointerUp: cancelPress,
      onPointerCancel: cancelPress,
      onPointerLeave: cancelPress,
    }
  }

  return { pressHandlers, clickFollowsLongPress, clickCheckbox }
}
