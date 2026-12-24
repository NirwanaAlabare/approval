import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchListsWaitingForApproval } from '../api/listApprovalApi'
import type { ApprovalQueueDefinition } from '../approvalQueues'
import type { PaymentVoucherList } from '../types'

/**
 * Mengambil dokumen yang menunggu di satu antrean approval.
 *
 *   const { paymentVoucherLists, isLoading, reloadPaymentVoucherLists } = useListsWaitingForApproval(queue)
 *
 * `userHasNoAccess` bernilai true kalau backend menjawab 403: username NDS pengguna
 * belum diberi menu antrean ini (queue.signalBitMenu) di SignalBit.
 */
export function useListsWaitingForApproval(queue: ApprovalQueueDefinition) {
  const [paymentVoucherLists, setPaymentVoucherLists] = useState<PaymentVoucherList[]>([])
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)
  const [reloadRequestNumber, setReloadRequestNumber] = useState(0)

  useEffect(() => {
    // Kalau komponen sudah ditutup sebelum data datang, hasilnya diabaikan.
    let componentIsStillOpen = true

    fetchListsWaitingForApproval(queue)
      .then((listsFromBackend) => {
        if (!componentIsStillOpen) return
        setPaymentVoucherLists(listsFromBackend)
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
  }, [queue, reloadRequestNumber])

  const reloadPaymentVoucherLists = useCallback(() => {
    setIsLoading(true)
    setReloadRequestNumber((previousNumber) => previousNumber + 1)
  }, [])

  return { paymentVoucherLists, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reloadPaymentVoucherLists }
}
