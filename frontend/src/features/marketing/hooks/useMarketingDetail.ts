import axios from 'axios'
import { useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchBomDetail, fetchCostingDetail } from '../api/marketingApprovalApi'
import type { MarketingApprovalDefinition } from '../marketingApprovals'
import type { BomDetail, CostingDetail } from '../types'

type LoadedDetail = { kind: 'costing'; costing: CostingDetail } | { kind: 'bom'; bom: BomDetail }

/** Detail satu Costing / BOM. Pasang komponennya dengan key={id} supaya data lama tidak tampil untuk dokumen lain. */
export function useMarketingDetail(approval: MarketingApprovalDefinition, documentId: number) {
  const [detail, setDetail] = useState<LoadedDetail | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const request = approval.isBom
      ? fetchBomDetail(approval, documentId, controller.signal).then((bom): LoadedDetail => ({ kind: 'bom', bom }))
      : fetchCostingDetail(approval, documentId, controller.signal).then((costing): LoadedDetail => ({
          kind: 'costing',
          costing,
        }))

    request
      .then((loaded) => {
        setDetail(loaded)
        setErrorMessage(null)
      })
      .catch((error: unknown) => {
        if (axios.isCancel(error)) return
        setErrorMessage(getReadableErrorMessage(error))
      })

    return () => controller.abort()
  }, [approval, documentId])

  return {
    costing: detail?.kind === 'costing' ? detail.costing : null,
    bom: detail?.kind === 'bom' ? detail.bom : null,
    isLoading: detail === null && errorMessage === null,
    errorMessage,
  }
}
