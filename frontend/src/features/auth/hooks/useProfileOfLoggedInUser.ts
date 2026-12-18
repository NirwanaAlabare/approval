import { useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchProfileOfLoggedInUser } from '../api/authApi'
import type { UserProfile } from '../types'

/**
 * Mengambil profil lengkap pengguna yang sedang login dari endpoint /me.
 *
 *   const { userProfile, isLoading, errorMessage } = useProfileOfLoggedInUser()
 */
export function useProfileOfLoggedInUser() {
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    // Kalau komponen sudah ditutup sebelum data datang, hasilnya diabaikan.
    let componentIsStillOpen = true

    fetchProfileOfLoggedInUser()
      .then((profileFromBackend) => {
        if (componentIsStillOpen) {
          setUserProfile(profileFromBackend)
        }
      })
      .catch((error: unknown) => {
        if (componentIsStillOpen) {
          setErrorMessage(getReadableErrorMessage(error))
        }
      })
      .finally(() => {
        if (componentIsStillOpen) {
          setIsLoading(false)
        }
      })

    return () => {
      componentIsStillOpen = false
    }
  }, [])

  return { userProfile, isLoading, errorMessage }
}
