import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchFinanceDocuments } from '../api/financeApprovalApi'
import type { FinanceApprovalDefinition } from '../financeApprovals'
import type { FinanceDocument } from '../types'

/**
 * Mengambil semua dokumen yang menunggu approval di menu ini (pencarian dan halaman dikerjakan di browser,
 * sama dengan DataTable di halaman PHP-nya).
 * `userHasNoAccess` bernilai true kalau backend menjawab 403: menu ini belum dinyalakan di User Role.
 */
export function useFinanceDocuments(approval: FinanceApprovalDefinition) {
  const [documents, setDocuments] = useState<FinanceDocument[]>([])
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)
  const [reloadNumber, setReloadNumber] = useState(0)

  useEffect(() => {
    // Kalau komponen sudah ditutup sebelum data datang, hasilnya diabaikan.
    let componentIsStillOpen = true

    fetchFinanceDocuments(approval)
      .then((documentsFromBackend) => {
        if (!componentIsStillOpen) return
        setDocuments(documentsFromBackend)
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

  return { documents, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload }
}
