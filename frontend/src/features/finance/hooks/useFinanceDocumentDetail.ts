import axios from 'axios'
import { useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchFinanceDocumentDetail } from '../api/financeApprovalApi'
import type { FinanceApprovalDefinition } from '../financeApprovals'
import type { FinanceDocumentDetail } from '../types'

/** Detail satu dokumen. Pasang komponennya dengan key={number} supaya data lama tidak tampil untuk dokumen lain. */
export function useFinanceDocumentDetail(approval: FinanceApprovalDefinition, number: string) {
  const [detail, setDetail] = useState<FinanceDocumentDetail | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    fetchFinanceDocumentDetail(approval, number, controller.signal)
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
