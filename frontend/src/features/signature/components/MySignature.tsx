import { useEffect, useState } from 'react'

import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchMySignature, saveMySignature } from '../api/signatureApi'
import type { SavedSignature } from '../types'
import { SignaturePad } from './SignaturePad'

const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-24 11:10:19" menjadi "24 Dec 2026, 11:10". */
function formatSavedAt(savedAt: string): string {
  const [year, month, day] = savedAt.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return savedAt
  return `${day} ${SHORT_MONTH_NAMES[month - 1]} ${year}, ${savedAt.slice(11, 16)}`
}

/**
 * TTD digital milik pengguna yang sedang login: menampilkan TTD yang tersimpan, atau kotak untuk
 * menggambarnya. Menggambar ulang menyimpan TTD baru; yang lama tetap ada di backend.
 */
export function MySignature() {
  const [savedSignature, setSavedSignature] = useState<SavedSignature | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRedrawing, setIsRedrawing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    // Kalau halaman sudah ditutup sebelum data datang, hasilnya diabaikan.
    let pageIsStillOpen = true

    fetchMySignature()
      .then((signature) => {
        if (pageIsStillOpen) setSavedSignature(signature)
      })
      .catch((error: unknown) => {
        if (pageIsStillOpen) setErrorMessage(getReadableErrorMessage(error))
      })
      .finally(() => {
        if (pageIsStillOpen) setIsLoading(false)
      })

    return () => {
      pageIsStillOpen = false
    }
  }, [])

  async function saveDrawing(imageDataUrl: string) {
    setErrorMessage(null)
    setSuccessMessage(null)
    setIsSaving(true)

    try {
      setSavedSignature(await saveMySignature(imageDataUrl))
      setIsRedrawing(false)
      setSuccessMessage('Signature saved.')
    } catch (error) {
      setErrorMessage(getReadableErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  function startRedrawing() {
    setSuccessMessage(null)
    setErrorMessage(null)
    setIsRedrawing(true)
  }

  if (isLoading) {
    return (
      <div className="signature-loading" aria-busy="true">
        <span className="visually-hidden">Loading your signature</span>
      </div>
    )
  }

  return (
    <div className="signature-section">
      {errorMessage && <p className="alert alert-error">{errorMessage}</p>}
      {successMessage && <p className="alert alert-success">{successMessage}</p>}

      {savedSignature && !isRedrawing ? (
        <>
          <div className="signature-saved-paper">
            <img src={savedSignature.imageDataUrl} alt="Your saved signature" />
          </div>
          <div className="signature-saved-footer">
            <p className="signature-saved-date">Saved {formatSavedAt(savedSignature.savedAt)}</p>
            <button type="button" className="button" onClick={startRedrawing}>
              Draw a new signature
            </button>
          </div>
        </>
      ) : (
        <SignaturePad
          isSaving={isSaving}
          onSave={saveDrawing}
          onCancel={savedSignature ? () => setIsRedrawing(false) : undefined}
        />
      )}
    </div>
  )
}
