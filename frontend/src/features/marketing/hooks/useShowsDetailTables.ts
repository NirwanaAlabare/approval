import { useMatchesMediaQuery } from '@/lib/useMatchesMediaQuery'

/** Mulai lebar ini (PC dan tablet) baris detail tampil sebagai tabel; di bawahnya (HP) sebagai kartu. */
const DETAIL_TABLE_MEDIA_QUERY = '(min-width: 760px)'

/** true = tabel (PC / tablet), false = kartu (HP). Ikut berubah saat jendela diubah ukurannya atau layar diputar. */
export function useShowsDetailTables(): boolean {
  return useMatchesMediaQuery(DETAIL_TABLE_MEDIA_QUERY)
}
