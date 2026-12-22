import { useContext } from 'react'

import { AuthenticationContext, type AuthenticationState } from '../context/AuthenticationContext'

/**
 * Cara memakai di komponen mana pun:
 *
 *   const { loggedInUser, isLoggedIn, logIn, logOut } = useAuthentication()
 */
export function useAuthentication(): AuthenticationState {
  const authenticationState = useContext(AuthenticationContext)

  if (authenticationState === null) {
    throw new Error('useAuthentication() hanya bisa dipakai di dalam <AuthenticationProvider>.')
  }

  return authenticationState
}
