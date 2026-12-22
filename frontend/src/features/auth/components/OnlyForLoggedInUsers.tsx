import { Navigate, Outlet, useLocation } from 'react-router'

import { useAuthentication } from '../hooks/useAuthentication'

/**
 * Penjaga halaman: hanya pengguna yang sudah login yang boleh masuk.
 * Yang belum login dikirim ke /login, lalu setelah login dikembalikan ke halaman tujuan semula.
 */
export function OnlyForLoggedInUsers() {
  const { isLoggedIn } = useAuthentication()
  const currentLocation = useLocation()

  if (!isLoggedIn) {
    return <Navigate to="/login" replace state={{ pageBeforeLogin: currentLocation.pathname }} />
  }

  return <Outlet />
}
