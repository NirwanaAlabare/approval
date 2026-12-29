import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchMarketingDocuments } from '../api/marketingApprovalApi'
import type { MarketingApprovalDefinition } from '../marketingApprovals'
import type { MarketingDocumentPage, MarketingListQuery, MarketingStatus } from '../types'

/**
 * Mengambil satu halaman daftar Costing / BOM. Selama halaman berikutnya dimuat, halaman sebelumnya tetap tampil.
 * `loadedStatus` = status yang datanya sedang tampil (bisa berbeda sebentar setelah pindah tab).
 * `userHasNoAccess` bernilai true kalau backend menjawab 403 (menu belum dinyalakan di User Role).
 */
export function useMarketingDocuments(approval: MarketingApprovalDefinition, query: MarketingListQuery) {
  const { status, keyword, sortOrder, page, perPage } = query
  const [loaded, setLoaded] = useState<{ key: string; status: MarketingStatus; page: MarketingDocumentPage } | null>(
    null,
  )
  const [failure, setFailure] = useState<{ key: string; message: string; isForbidden: boolean } | null>(null)
  const [reloadNumber, setReloadNumber] = useState(0)
  const requestKey = JSON.stringify([approval.id, status, keyword, sortOrder, page, perPage, reloadNumber])

  useEffect(() => {
    const controller = new AbortController()
    const key = JSON.stringify([approval.id, status, keyword, sortOrder, page, perPage, reloadNumber])

    fetchMarketingDocuments(approval, { status, keyword, sortOrder, page, perPage }, controller.signal)
      .then((documentPage) => {
        setLoaded({ key, status, page: documentPage })
        setFailure(null)
      })
      .catch((error: unknown) => {
        if (axios.isCancel(error)) return
        setFailure({
          key,
          message: getReadableErrorMessage(error),
          isForbidden: axios.isAxiosError(error) && error.response?.status === 403,
        })
      })

    return () => controller.abort()
  }, [approval, status, keyword, sortOrder, page, perPage, reloadNumber])

  const reload = useCallback(() => setReloadNumber((number) => number + 1), [])

  return {
    documentPage: loaded?.page ?? null,
    loadedStatus: loaded?.status ?? null,
    hasLoadedOnce: loaded !== null,
    isLoading: loaded?.key !== requestKey && failure?.key !== requestKey,
    errorMessage: failure?.message ?? null,
    userHasNoAccess: failure?.isForbidden ?? false,
    reload,
  }
}
