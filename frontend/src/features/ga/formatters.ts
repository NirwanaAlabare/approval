export const rupiah = (value: number | null) => `Rp ${(value ?? 0).toLocaleString('id-ID')}`

export const namaOf = (row: { nama: string | null; enroll_id: string | null }) => row.nama || `Enroll ID ${row.enroll_id ?? '-'}`

export const initialsOf = (row: { nama: string | null }) =>
  (row.nama ?? 'GA')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
    import type { Ga } from './types'

export const posisiOf = (row: Ga) => {
  if (row.status === 'DITOLAK') return 'Cancelled'
  if (row.posisi === undefined) return '-' // backend belum mengirim posisi
  return row.posisi ? `Waiting ${row.posisi}` : 'Fully approved'
}
export const statusStyle = (row: Ga) => {
  const [color, background] =
    row.status === 'DITOLAK'
      ? ['#b91c1c', '#fee2e2'] // merah: dibatalkan
      : row.posisi
        ? ['#b45309', '#fef3c7'] // oranye: masih menunggu
        : ['#15803d', '#dcfce7'] // hijau: selesai

  return {
    display: 'inline-block',
    padding: '4px 12px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: 'nowrap' as const,
    color,
    background,
  }
}