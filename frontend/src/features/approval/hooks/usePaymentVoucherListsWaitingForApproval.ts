import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchPaymentVoucherListsWaitingForApproval } from '../api/paymentVoucherListApprovalApi'
import type { PaymentVoucherList } from '../types'

/**
 * Mengambil daftar PVL yang menunggu approval.
 *
 *   const { paymentVoucherLists, isLoading, reloadPaymentVoucherLists } = usePaymentVoucherListsWaitingForApproval()
 *
 * `userHasNoAccess` bernilai true kalau backend menjawab 403: username NDS pengguna
 * belum diberi menu "Approval Payment Voucher List" di SignalBit.
 */
export function usePaymentVoucherListsWaitingForApproval() {
  const [paymentVoucherLists, setPaymentVoucherLists] = useState<PaymentVoucherList[]>([])
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [userHasNoAccess, setUserHasNoAccess] = useState(false)
  const [reloadRequestNumber, setReloadRequestNumber] = useState(0)

  useEffect(() => {
    // Kalau komponen sudah ditutup sebelum data datang, hasilnya diabaikan.
    let componentIsStillOpen = true

    fetchPaymentVoucherListsWaitingForApproval()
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
  }, [reloadRequestNumber])

  const reloadPaymentVoucherLists = useCallback(() => {
    setIsLoading(true)
    setReloadRequestNumber((previousNumber) => previousNumber + 1)
  }, [])

  return { paymentVoucherLists, hasLoadedOnce, isLoading, errorMessage, userHasNoAccess, reloadPaymentVoucherLists }
}
