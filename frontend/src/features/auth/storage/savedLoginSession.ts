import type { LoginSession } from '../types'

/*
 * Tempat menyimpan sesi login di browser.
 *
 * - "Ingat saya" dicentang     -> localStorage   (tetap ada walau browser ditutup)
 * - "Ingat saya" tidak dicentang -> sessionStorage (hilang saat tab/browser ditutup)
 */

const STORAGE_KEY = 'login-session'

export function saveLoginSession(loginSession: LoginSession) {
  clearSavedLoginSession()

  const chosenStorage = loginSession.rememberMe ? localStorage : sessionStorage
  chosenStorage.setItem(STORAGE_KEY, JSON.stringify(loginSession))
}

/**
 * Membaca sesi login yang tersimpan.
 * Mengembalikan null kalau belum login, datanya rusak, atau token sudah kedaluwarsa.
 */
export function readSavedLoginSession(): LoginSession | null {
  const savedText = localStorage.getItem(STORAGE_KEY) ?? sessionStorage.getItem(STORAGE_KEY)

  if (!savedText) {
    return null
  }

  try {
    const loginSession = JSON.parse(savedText) as LoginSession

    if (hasLoginSessionExpired(loginSession)) {
      clearSavedLoginSession()
      return null
    }

    return loginSession
  } catch {
    // Isi storage rusak atau diubah manual: anggap saja belum login.
    clearSavedLoginSession()
    return null
  }
}

export function readSavedLoginToken(): string | null {
  return readSavedLoginSession()?.token ?? null
}

export function clearSavedLoginSession() {
  localStorage.removeItem(STORAGE_KEY)
  sessionStorage.removeItem(STORAGE_KEY)
}

function hasLoginSessionExpired(loginSession: LoginSession): boolean {
  const expirationTime = new Date(loginSession.expiresAt).getTime()

  // Kalau tanggalnya tidak bisa dibaca, biarkan backend yang memutuskan (akan menjawab 401).
  if (Number.isNaN(expirationTime)) {
    return false
  }

  return Date.now() >= expirationTime
}
