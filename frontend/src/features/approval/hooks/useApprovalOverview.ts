import { useEffect, useState } from 'react'

import { fetchApprovalOverview } from '../api/paymentVoucherListApprovalApi'
import { listenToApprovalQueueChanges } from '../approvalQueueEvents'
import type { ApprovalOverview } from '../types'

/**
 * Ringkasan antrean approval (jumlah PVL yang menunggu, dll.) untuk badge navbar dan Dashboard.
 * Dimuat ulang setiap `refreshKey` berubah (misalnya alamat halaman) dan setiap ada approve/cancel.
 * Bernilai null sampai data pertama datang; kalau gagal dimuat, nilai terakhir tetap dipakai
 * karena badge hanya pelengkap.
 */
export function useApprovalOverview(refreshKey = '') {
  const [approvalOverview, setApprovalOverview] = useState<ApprovalOverview | null>(null)
  const [queueChangeNumber, setQueueChangeNumber] = useState(0)

  useEffect(() => listenToApprovalQueueChanges(() => setQueueChangeNumber((number) => number + 1)), [])

  useEffect(() => {
    let componentIsStillOpen = true

    fetchApprovalOverview()
      .then((overview) => {
        if (componentIsStillOpen) setApprovalOverview(overview)
      })
      .catch(() => {
        // Sengaja diam: halaman tetap jalan tanpa badge.
      })

    return () => {
      componentIsStillOpen = false
    }
  }, [refreshKey, queueChangeNumber])

  return approvalOverview
}
