import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchPoGeneralApprovals } from '../api/poGeneralApi'
import type { PoGeneralApprovalDefinition } from '../poGeneral'
import type { PoGeneralApprovalData } from '../types'

const EMPTY_DATA: PoGeneralApprovalData = { waiting: [], history: [], historyLimit: 100 }

/**
 * Mengambil halaman approval satu tahap sekaligus (jumlahnya sedikit, jadi tab, pencarian dan halaman dikerjakan di
 * browser, sama dengan halaman NDS-nya).
 * `userHasNoAccess` bernilai true kalau backend menjawab 403: menu ini belum dinyalakan di User Role.
 */
export function usePoGeneralApprovals(approval: PoGeneralApprovalDefinition) {
  const [data, setData] = useState<PoGeneralApprovalData>(EMPTY_DATA)
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)
  const [reloadNumber, setReloadNumber] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    fetchPoGeneralApprovals(approval, controller.signal)
      .then((loaded) => {
        setData(loaded)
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
  }, [approval, reloadNumber])

  const reload = useCallback(() => {
    setIsLoading(true)
    setReloadNumber((number) => number + 1)
  }, [])

  return { data, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reload }
}
