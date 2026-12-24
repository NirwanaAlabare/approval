import { backendApi } from '@/lib/backendApi'

import type { SavedSignature, SignatureFromBackend } from '../types'

function toSavedSignature(signature: SignatureFromBackend): SavedSignature {
  return { id: signature.id, imageDataUrl: signature.image, savedAt: signature.created_at }
}

/** TTD terbaru milik pengguna yang sedang login, atau null kalau belum pernah menggambar. */
export async function fetchMySignature(): Promise<SavedSignature | null> {
  const response = await backendApi.get<{ data: SignatureFromBackend | null }>('/signature')
  return response.data.data ? toSavedSignature(response.data.data) : null
}

/** Menyimpan TTD baru (PNG data URL). TTD lama tetap disimpan di backend. */
export async function saveMySignature(imageDataUrl: string): Promise<SavedSignature> {
  const response = await backendApi.post<{ data: SignatureFromBackend }>('/signature', { image: imageDataUrl })
  return toSavedSignature(response.data.data)
}
