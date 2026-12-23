import { useCallback, useSyncExternalStore } from 'react'

/** Layar HP: sampai lebar ini tampilan mengikuti prototipe "Approval HP" apa adanya (sama dengan @media di index.css). */
export const PHONE_SCREEN_MEDIA_QUERY = '(max-width: 600px)'

/**
 * Bernilai true selama layar cocok dengan media query CSS, misalnya `'(max-width: 600px)'`.
 * Ikut berubah saat ukuran jendela berubah atau HP/tablet diputar.
 *
 *   const isPhoneScreen = useMatchesMediaQuery(PHONE_SCREEN_MEDIA_QUERY)
 */
export function useMatchesMediaQuery(mediaQuery: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mediaQueryList = window.matchMedia(mediaQuery)
      mediaQueryList.addEventListener('change', onChange)
      return () => mediaQueryList.removeEventListener('change', onChange)
    },
    [mediaQuery],
  )

  return useSyncExternalStore(subscribe, () => window.matchMedia(mediaQuery).matches)
}
