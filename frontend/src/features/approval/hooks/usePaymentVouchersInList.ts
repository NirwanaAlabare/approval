import { useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchPaymentVouchersInList } from '../api/paymentVoucherListApprovalApi'
import type { PaymentVoucherInList } from '../types'

/**
 * Mengambil Payment Voucher di dalam satu PVL.
 * Komponen yang memakainya sebaiknya diberi `key={plNumber}`, supaya setiap PVL
 * yang dibuka mulai lagi dari keadaan "sedang memuat".
 */
export function usePaymentVouchersInList(plNumber: string) {
  const [paymentVouchers, setPaymentVouchers] = useState<PaymentVoucherInList[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let componentIsStillOpen = true

    fetchPaymentVouchersInList(plNumber)
      .then((vouchersFromBackend) => {
        if (componentIsStillOpen) setPaymentVouchers(vouchersFromBackend)
      })
      .catch((error: unknown) => {
        if (componentIsStillOpen) setErrorMessage(getReadableErrorMessage(error))
      })
      .finally(() => {
        if (componentIsStillOpen) setIsLoading(false)
      })

    return () => {
      componentIsStillOpen = false
    }
  }, [plNumber])

  return { paymentVouchers, isLoading, errorMessage }
}
