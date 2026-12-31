import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchPoNonGeneralApprovals } from '../api/poNonGeneralApi'
import type { PoNonGeneralApprovalDefinition } from '../poNonGeneral'
import type { PoNonGeneralApprovalData } from '../types'

const EMPTY_DATA: PoNonGeneralApprovalData = {
  waiting: [],
  unlock: [],
  approved: [],
  cancelled: [],
  approvedTotal: 0,
  cancelledTotal: 0,
  listLimit: 100,
  canUnlock: false,
}

/**
 * Mengambil halaman approval satu tahap sekaligus (tab, pencarian dan halaman dikerjakan di browser).
 * `userHasNoAccess` bernilai true kalau backend menjawab 403: menu ini belum dinyalakan di User Role.
 */
export function usePoNonGeneralApprovals(approval: PoNonGeneralApprovalDefinition) {
  const [data, setData] = useState<PoNonGeneralApprovalData>(EMPTY_DATA)
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)
  const [reloadNumber, setReloadNumber] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    fetchPoNonGeneralApprovals(approval, controller.signal)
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
