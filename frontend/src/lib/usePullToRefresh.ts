import { useEffect, useState } from 'react'

/** Jarak tarikan (px) yang cukup untuk memuat ulang saat jari dilepas. */
export const PULL_TO_REFRESH_THRESHOLD_PX = 64
const MAX_PULL_DISTANCE_PX = 100
/** Gerakan jari diperlambat supaya tarikan terasa "berat", seperti di aplikasi Android. */
const PULL_RESISTANCE = 0.5

interface PullToRefreshOptions {
  isEnabled: boolean
  /** true selama data sedang dimuat ulang; indikator terus berputar sampai ini kembali false. */
  isRefreshing: boolean
  onRefresh: () => void
}

/**
 * Tarik ke bawah untuk memuat ulang (layar sentuh), seperti aplikasi Android: saat halaman sudah di paling atas,
 * tarik jari ke bawah lalu lepaskan setelah melewati batas.
 *
 *   const { pullDistance, isRefreshingFromPull } = usePullToRefresh({ isEnabled, isRefreshing, onRefresh })
 *
 * `pullDistance` = jarak tarikan sekarang (0 kalau tidak sedang menarik), untuk posisi indikatornya.
 * Matikan tarik-untuk-refresh bawaan browser dengan CSS `overscroll-behavior-y: contain` selama ini aktif.
 */
export function usePullToRefresh({ isEnabled, isRefreshing, onRefresh }: PullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0)
  const [refreshWasRequested, setRefreshWasRequested] = useState(false)
  const [previousIsRefreshing, setPreviousIsRefreshing] = useState(isRefreshing)

  // Pemuatan ulang selesai: indikator berhenti berputar.
  if (previousIsRefreshing !== isRefreshing) {
    setPreviousIsRefreshing(isRefreshing)
    if (!isRefreshing) setRefreshWasRequested(false)
  }

  useEffect(() => {
    if (!isEnabled) return

    let startPoint: { x: number; y: number } | null = null
    let currentDistance = 0

    function changeDistance(distance: number) {
      if (distance === currentDistance) return
      currentDistance = distance
      setPullDistance(distance)
    }

    function startPull(event: TouchEvent) {
      const touch = event.touches[0]
      // Hanya dari posisi paling atas, dengan satu jari, dan tidak saat ada lapisan yang mengunci gulir
      // halaman (menu samping, panel, dialog).
      const canStart =
        touch !== undefined &&
        event.touches.length === 1 &&
        window.scrollY <= 0 &&
        document.body.style.overflow !== 'hidden'
      startPoint = canStart ? { x: touch.clientX, y: touch.clientY } : null
      changeDistance(0)
    }

    function movePull(event: TouchEvent) {
      const touch = event.touches[0]
      if (!startPoint || !touch) return

      const draggedDown = touch.clientY - startPoint.y
      const draggedSideways = Math.abs(touch.clientX - startPoint.x)
      // Gerakan pertama lebih banyak ke samping: pengguna tidak sedang menarik ke bawah.
      if (currentDistance === 0 && draggedSideways > Math.max(draggedDown, 0)) {
        startPoint = null
        return
      }
      changeDistance(draggedDown > 0 ? Math.min(MAX_PULL_DISTANCE_PX, Math.round(draggedDown * PULL_RESISTANCE)) : 0)
    }

    function endPull() {
      if (!startPoint) return
      startPoint = null
      if (currentDistance >= PULL_TO_REFRESH_THRESHOLD_PX) {
        setRefreshWasRequested(true)
        onRefresh()
      }
      changeDistance(0)
    }

    function cancelPull() {
      startPoint = null
      changeDistance(0)
    }

    window.addEventListener('touchstart', startPull, { passive: true })
    window.addEventListener('touchmove', movePull, { passive: true })
    window.addEventListener('touchend', endPull)
    window.addEventListener('touchcancel', cancelPull)
    return () => {
      window.removeEventListener('touchstart', startPull)
      window.removeEventListener('touchmove', movePull)
      window.removeEventListener('touchend', endPull)
      window.removeEventListener('touchcancel', cancelPull)
      setPullDistance(0)
    }
  }, [isEnabled, onRefresh])

  return { pullDistance, isRefreshingFromPull: refreshWasRequested && isRefreshing }
}
