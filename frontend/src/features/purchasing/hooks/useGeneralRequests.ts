import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchGeneralRequests } from '../api/generalRequestApi'
import type { GeneralRequest } from '../types'

/**
 * Mengambil semua General Request user ini sekaligus (jumlahnya sedikit, jadi tab, pencarian dan halaman dikerjakan
 * di browser, sama dengan halaman NDS-nya).
 * `userHasNoAccess` bernilai true kalau backend menjawab 403: menu ini belum dinyalakan di User Role.
 */
export function useGeneralRequests() {
  const [requests, setRequests] = useState<GeneralRequest[]>([])
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)
  const [reloadNumber, setReloadNumber] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    fetchGeneralRequests(controller.signal)
      .then((list) => {
        setRequests(list.requests)
        setErrorMessage(null)
        setUserHasNoAccess(false)
        setHasLoadedOnce(true)
      })
      .catch((error: unknown) => {
        if (axios.isCancel(error)) return
        setUserHasNoAccess(axios.isAxiosError(error) && error.response?.status === 403)
        setErrorMessage(getReadableErrorMessage(error))
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })

    return () => controller.abort()
  }, [reloadNumber])

  const reload = useCallback(() => {
    setIsLoading(true)
    setReloadNumber((number) => number + 1)
  }, [])

  return { requests, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload }
}
