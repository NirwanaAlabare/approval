import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { logInWithUsernameAndPassword } from '../api/authApi'
import { clearSavedLoginSession, readSavedLoginSession, saveLoginSession } from '../storage/savedLoginSession'
import type { LoginFormValues, LoginSession } from '../types'
import { AuthenticationContext, type AuthenticationState } from './AuthenticationContext'

const ACCESS_TYPES_THAT_COUNT_AS_ADMIN = ['admin', 'superadmin']

/**
 * Membungkus seluruh aplikasi supaya semua komponen tahu siapa yang sedang login.
 * Saat halaman dibuka, sesi login yang tersimpan di browser langsung dibaca kembali.
 */
export function AuthenticationProvider({ children }: { children: ReactNode }) {
  const [loginSession, setLoginSession] = useState<LoginSession | null>(() => readSavedLoginSession())

  const logIn = useCallback(async (loginForm: LoginFormValues) => {
    const newLoginSession = await logInWithUsernameAndPassword(loginForm)

    saveLoginSession(newLoginSession)
    setLoginSession(newLoginSession)
  }, [])

  const logOut = useCallback(() => {
    clearSavedLoginSession()
    setLoginSession(null)
  }, [])

  const authenticationState = useMemo<AuthenticationState>(() => {
    const loggedInUser = loginSession?.user ?? null
    const accessType = loggedInUser?.accessType ?? ''

    return {
      loggedInUser,
      isLoggedIn: loggedInUser !== null,
      isAdmin: ACCESS_TYPES_THAT_COUNT_AS_ADMIN.includes(accessType),
      logIn,
      logOut,
    }
  }, [loginSession, logIn, logOut])

  return <AuthenticationContext value={authenticationState}>{children}</AuthenticationContext>
}
