import { createContext } from 'react'

import type { LoggedInUser, LoginFormValues } from '../types'

/** Semua yang bisa diakses komponen lain lewat useAuthentication(). */
export interface AuthenticationState {
  /** Pengguna yang sedang login, atau null kalau belum login. */
  loggedInUser: LoggedInUser | null
  isLoggedIn: boolean
  /** Sama dengan aturan IsAdmin di backend: accessType "admin" atau "superadmin". */
  isAdmin: boolean
  logIn: (loginForm: LoginFormValues) => Promise<void>
  logOut: () => void
}

export const AuthenticationContext = createContext<AuthenticationState | null>(null)
