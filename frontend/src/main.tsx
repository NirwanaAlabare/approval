import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from '@/app/App'
import { clearSavedLoginSession, readSavedLoginToken } from '@/features/auth'
import { connectBackendApiToLoginSession } from '@/lib/backendApi'

import './index.css'

// Sambungkan pemanggil API ke sesi login, sebelum aplikasi mulai tampil:
// - setiap request otomatis membawa token login
// - kalau backend bilang token sudah tidak berlaku, sesi dihapus dan pengguna kembali ke /login
connectBackendApiToLoginSession({
  getCurrentLoginToken: readSavedLoginToken,
  whenLoginHasExpired: () => {
    clearSavedLoginSession()
    window.location.assign('/login')
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
