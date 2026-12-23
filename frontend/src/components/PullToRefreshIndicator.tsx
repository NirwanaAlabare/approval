import type { CSSProperties } from 'react'

import { PULL_TO_REFRESH_THRESHOLD_PX } from '@/lib/usePullToRefresh'

import { RefreshIcon } from './icons'

interface PullToRefreshIndicatorProperties {
  /** Jarak tarikan sekarang dari usePullToRefresh. */
  pullDistance: number
  isRefreshing: boolean
}

/**
 * Lingkaran putih yang turun dari bawah navbar mengikuti jari (seperti aplikasi Android).
 * Ikonnya berputar sesuai jarak tarikan, berubah biru saat sudah cukup jauh, dan terus berputar selama memuat ulang.
 */
export function PullToRefreshIndicator({ pullDistance, isRefreshing }: PullToRefreshIndicatorProperties) {
  const isPulling = pullDistance > 0 && !isRefreshing
  const className = [
    'pull-to-refresh',
    (isPulling || isRefreshing) && 'is-shown',
    isPulling && 'is-pulling',
    pullDistance >= PULL_TO_REFRESH_THRESHOLD_PX && 'is-ready',
    isRefreshing && 'is-refreshing',
  ]
    .filter(Boolean)
    .join(' ')

  const style = {
    '--pull-distance': `${isRefreshing ? PULL_TO_REFRESH_THRESHOLD_PX : pullDistance}px`,
    '--pull-progress': Math.min(1, pullDistance / PULL_TO_REFRESH_THRESHOLD_PX),
  } as CSSProperties

  return (
    <div className={className} style={style}>
      <span className="pull-to-refresh-circle" aria-hidden="true">
        <RefreshIcon size={20} />
      </span>
      <span className="visually-hidden" role="status">
        {isRefreshing ? 'Refreshing…' : ''}
      </span>
    </div>
  )
}
