import { PullToRefreshIndicator } from '@/components/PullToRefreshIndicator'
import { PHONE_SCREEN_MEDIA_QUERY, useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'
import { usePullToRefresh } from '@/lib/usePullToRefresh'

interface ModulePagePullToRefreshProperties {
  /** false selama angka pertama belum dimuat: belum ada yang perlu dimuat ulang. */
  hasLoadedOnce: boolean
  isRefreshing: boolean
  onRefresh: () => void
}

/**
 * HP: tarik halaman Modules atau halaman grup ke bawah untuk memuat ulang angka-angkanya (dan angka di menu
 * samping), sama seperti di halaman antrean.
 */
export function ModulePagePullToRefresh({ hasLoadedOnce, isRefreshing, onRefresh }: ModulePagePullToRefreshProperties) {
  const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
  const isEnabled = isPhoneScreen && hasLoadedOnce
  const { pullDistance, isRefreshingFromPull } = usePullToRefresh({ isEnabled, isRefreshing, onRefresh })

  if (!isEnabled) return null
  return <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshingFromPull} />
}
