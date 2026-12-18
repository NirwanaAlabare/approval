import axios from 'axios'

import { backendApiUrl } from '@/config/environment'

/**
 * Satu-satunya pintu untuk berbicara dengan backend Go.
 * Semua file di folder `api/` memakai ini, bukan memanggil axios atau fetch sendiri.
 */
export const backendApi = axios.create({
  baseURL: backendApiUrl,
  headers: { 'Content-Type': 'application/json' },
})

/*
 * File ini sengaja tidak tahu apa-apa soal login, karena folder `lib/` tidak boleh
 * bergantung pada folder `features/`. Fitur auth yang "menyambungkan" dirinya ke sini
 * lewat fungsi connectBackendApiToLoginSession() di bawah, dan itu dipanggil sekali di main.tsx.
 */
let getCurrentLoginToken: () => string | null = () => null
let whenLoginHasExpired: () => void = () => {}

export function connectBackendApiToLoginSession(options: {
  getCurrentLoginToken: () => string | null
  whenLoginHasExpired: () => void
}) {
  getCurrentLoginToken = options.getCurrentLoginToken
  whenLoginHasExpired = options.whenLoginHasExpired
}

// Sebelum request dikirim: tempelkan token login (kalau ada) ke header Authorization.
backendApi.interceptors.request.use((request) => {
  const loginToken = getCurrentLoginToken()

  if (loginToken) {
    request.headers.Authorization = `Bearer ${loginToken}`
  }

  return request
})

// Setelah response diterima: kalau backend menjawab 401 (token tidak berlaku lagi),
// anggap sesi login sudah habis. Pengecualiannya request /login itu sendiri,
// karena di sana 401 artinya username atau password salah.
backendApi.interceptors.response.use(
  (response) => response,
  (error) => {
    const isUnauthorized = axios.isAxiosError(error) && error.response?.status === 401
    const isLoginRequest = axios.isAxiosError(error) && error.config?.url === '/login'

    if (isUnauthorized && !isLoginRequest) {
      whenLoginHasExpired()
    }

    return Promise.reject(error)
  },
)
