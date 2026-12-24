import { useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchPaymentVouchersInList } from '../api/listApprovalApi'
import type { ApprovalQueueDefinition } from '../approvalQueues'
import type { PaymentVoucherInList } from '../types'

/**
 * Mengambil Payment Voucher di dalam satu dokumen (PVL atau Payment List) di antrean ini.
 * Komponen yang memakainya sebaiknya diberi `key={plNumber}`, supaya setiap dokumen
 * yang dibuka mulai lagi dari keadaan "sedang memuat".
 */
export function usePaymentVouchersInList(queue: ApprovalQueueDefinition, plNumber: string) {
  const [paymentVouchers, setPaymentVouchers] = useState<PaymentVoucherInList[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let componentIsStillOpen = true

    fetchPaymentVouchersInList(queue, plNumber)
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
  }, [queue, plNumber])

  return { paymentVouchers, isLoading, errorMessage }
}
