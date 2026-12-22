import axios from 'axios'

/**
 * Mengubah error apa pun menjadi kalimat yang bisa langsung ditampilkan ke pengguna.
 *
 * Backend Go selalu mengirim error dalam bentuk { "error": "pesan" },
 * jadi pesan itu yang diambil lebih dulu.
 */
export function getReadableErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const messageFromBackend = error.response?.data?.error

    if (typeof messageFromBackend === 'string' && messageFromBackend.length > 0) {
      return messageFromBackend
    }

    const backendDidNotRespond = error.response === undefined
    if (backendDidNotRespond) {
      return 'Tidak bisa terhubung ke server. Pastikan backend sudah berjalan.'
    }

    return `Server mengalami masalah (kode ${error.response?.status}).`
  }

  if (error instanceof Error) {
    return error.message
  }

  return 'Terjadi kesalahan yang tidak terduga.'
}
