import { useEffect, useState } from 'react'

import { fetchApprovalOverview } from '../api/listApprovalApi'
import { listenToApprovalQueueChanges, notifyApprovalQueueChanged } from '../approvalQueueEvents'
import type { ApprovalOverview } from '../types'

/**
 * Ringkasan semua antrean approval (jumlah dokumen yang menunggu, hak akses, dll.) untuk menu samping
 * dan halaman Modules.
 * Dimuat ulang setiap `refreshKey` berubah (misalnya alamat halaman), setiap ada approve/cancel, dan setiap
 * aplikasi atau tab dibuka lagi (misalnya HP ditinggal lalu dibuka), supaya angkanya tidak ketinggalan.
 * Bernilai null sampai data pertama datang; kalau gagal dimuat, nilai terakhir tetap dipakai
 * karena badge hanya pelengkap.
 */
export function useApprovalOverview(refreshKey = '') {
  return useRefreshableApprovalOverview(refreshKey).approvalOverview
}

/**
 * Sama dengan useApprovalOverview, ditambah:
 * - isRefreshing: true selama ringkasan sedang dimuat (juga saat pertama kali);
 * - refresh(): muat ulang semua ringkasan di halaman (termasuk angka di menu samping), misalnya untuk
 *   tarik-untuk-refresh.
 */
export function useRefreshableApprovalOverview(refreshKey = '') {
  const [approvalOverview, setApprovalOverview] = useState<ApprovalOverview | null>(null)
  const [reloadNumber, setReloadNumber] = useState(0)
  const [finishedRequest, setFinishedRequest] = useState<string | null>(null)
  const request = `${refreshKey}#${reloadNumber}`

  useEffect(() => {
    const reload = () => setReloadNumber((number) => number + 1)
    const stopListening = listenToApprovalQueueChanges(reload)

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
    let componentIsStillOpen = true

    fetchApprovalOverview()
      .then((overview) => {
        if (componentIsStillOpen) setApprovalOverview(overview)
      })
      .catch(() => {
        // Sengaja diam: halaman tetap jalan tanpa badge.
      })
      .finally(() => {
        if (componentIsStillOpen) setFinishedRequest(request)
      })

    return () => {
      componentIsStillOpen = false
    }
  }, [request])

  return { approvalOverview, isRefreshing: finishedRequest !== request, refresh: notifyApprovalQueueChanged }
}
