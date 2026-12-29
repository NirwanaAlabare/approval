import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchFtrsWaitingForApproval } from '../api/purchasingApprovalApi'
import type { PurchasingApprovalDefinition } from '../purchasingApprovals'
import type { FtrDocument } from '../types'

/**
 * Mengambil semua FTR yang menunggu approval (jumlahnya sedikit, jadi pencarian dan halaman dikerjakan di browser,
 * sama dengan DataTable di halaman PHP-nya).
 * `userHasNoAccess` bernilai true kalau backend menjawab 403: menu ini belum dinyalakan di User Role.
 */
export function useFtrsWaitingForApproval(approval: PurchasingApprovalDefinition) {
  const [ftrs, setFtrs] = useState<FtrDocument[]>([])
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)
  const [reloadNumber, setReloadNumber] = useState(0)

  useEffect(() => {
    // Kalau komponen sudah ditutup sebelum data datang, hasilnya diabaikan.
    let componentIsStillOpen = true

    fetchFtrsWaitingForApproval(approval)
      .then((ftrsFromBackend) => {
        if (!componentIsStillOpen) return
        setFtrs(ftrsFromBackend)
        setErrorMessage(null)
        setUserHasNoAccess(false)
        setHasLoadedOnce(true)
      })
      .catch((error: unknown) => {
        if (!componentIsStillOpen) return
        setUserHasNoAccess(axios.isAxiosError(error) && error.response?.status === 403)
        setErrorMessage(getReadableErrorMessage(error))
      })
      .finally(() => {
        if (componentIsStillOpen) setIsLoading(false)
      })

    return () => {
      componentIsStillOpen = false
    }
  }, [approval, reloadNumber])

  const reload = useCallback(() => {
    setIsLoading(true)
    setReloadNumber((number) => number + 1)
  }, [])

  return { ftrs, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload }
}
