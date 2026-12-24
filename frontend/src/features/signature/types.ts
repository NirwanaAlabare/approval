/** TTD yang sudah disimpan, dalam bentuk yang dipakai di aplikasi. */
export type SavedSignature = {
  id: number
  /** Gambar PNG sebagai data URL, bisa langsung dipakai di <img src>. */
  imageDataUrl: string
  /** "2026-12-24 11:10:19" (waktu Jakarta). */
  savedAt: string
}

/** Bentuk TTD seperti yang dikirim backend. */
export type SignatureFromBackend = {
  id: number
  image: string
  created_at: string
}
