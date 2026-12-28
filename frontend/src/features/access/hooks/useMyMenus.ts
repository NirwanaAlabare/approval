import { useEffect, useState } from 'react'

import { fetchMyMenus } from '../api/accessApi'
import { listenToMyMenusChanges } from '../myMenusEvents'

/**
 * Menu terakhir yang diketahui, per user: halaman yang baru dibuka langsung memakainya (tanpa berkedip) sambil
 * memuat ulang dari backend. Disimpan per user supaya setelah ganti akun tidak tampil menu akun sebelumnya.
 */
let lastKnown: { userId: number; menus: string[] } | null = null

/**
 * Kunci menu yang boleh dibuka pengguna yang sedang login, yang dinyalakan di halaman User Role.
 * null = belum diketahui. Dimuat ulang setiap refreshKey berubah (misalnya pindah halaman), saat tab dibuka lagi,
 * dan setelah notifyMyMenusChanged().
 *
 *   const myMenus = useMyMenus(loggedInUser.id, pathname)
 */
export function useMyMenus(userId: number | undefined, refreshKey = ''): string[] | null {
  const [loaded, setLoaded] = useState(() => (lastKnown && lastKnown.userId === userId ? lastKnown : null))
  const [reloadNumber, setReloadNumber] = useState(0)

  useEffect(() => {
    const reload = () => setReloadNumber((number) => number + 1)
    const stopListening = listenToMyMenusChanges(reload)

    function reloadWhenShownAgain() {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', reloadWhenShownAgain)

    return () => {
      stopListening()
      document.removeEventListener('visibilitychange', reloadWhenShownAgain)
    }
  }, [])

  useEffect(() => {
    if (userId === undefined) return
    let componentIsStillOpen = true

    fetchMyMenus()
      .then((menus) => {
        lastKnown = { userId, menus }
        if (componentIsStillOpen) setLoaded(lastKnown)
      })
      .catch(() => {
        // Sengaja diam: menu yang butuh akses tetap tersembunyi, backend tetap menolak tanpa akses.
      })

    return () => {
      componentIsStillOpen = false
    }
  }, [userId, refreshKey, reloadNumber])

  return loaded && loaded.userId === userId ? loaded.menus : null
}
