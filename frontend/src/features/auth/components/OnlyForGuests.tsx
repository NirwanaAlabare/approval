import { Navigate, Outlet, useLocation } from 'react-router'

import { useAuthentication } from '../hooks/useAuthentication'

/**
 * Kebalikan dari OnlyForLoggedInUsers: halaman seperti /login hanya untuk yang belum login.
 *
 * Yang sudah login (termasuk yang baru saja berhasil login) diarahkan ke halaman
 * yang tadinya mau dibuka, atau ke dashboard kalau tidak ada.
 */
export function OnlyForGuests() {
  const { isLoggedIn } = useAuthentication()
  const currentLocation = useLocation()

  if (isLoggedIn) {
    const pageBeforeLogin: string = currentLocation.state?.pageBeforeLogin ?? '/'
    return <Navigate to={pageBeforeLogin} replace />
  }

  return <Outlet />
}
