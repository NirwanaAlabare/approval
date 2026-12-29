import axios from 'axios'
import { useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchFtrDetail } from '../api/purchasingApprovalApi'
import type { PurchasingApprovalDefinition } from '../purchasingApprovals'
import type { FtrDetail } from '../types'

/** Detail satu FTR. Pasang komponennya dengan key={number} supaya data lama tidak tampil untuk FTR lain. */
export function useFtrDetail(approval: PurchasingApprovalDefinition, number: string) {
  const [detail, setDetail] = useState<FtrDetail | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    fetchFtrDetail(approval, number, controller.signal)
      .then((loadedDetail) => {
        setDetail(loadedDetail)
        setErrorMessage(null)
      })
      .catch((error: unknown) => {
        if (axios.isCancel(error)) return
        setErrorMessage(getReadableErrorMessage(error))
      })

    return () => controller.abort()
  }, [approval, number])

  return { detail, isLoading: detail === null && errorMessage === null, errorMessage }
}
