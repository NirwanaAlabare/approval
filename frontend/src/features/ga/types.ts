export interface Ga {
  id: number
  no_form: string | null
  kartu_id: number | null
  enroll_id: string | null
  nama: string | null
  kartu: string | null
  tanggal: string | null
  tujuan: string | null
  total: number | null
  status: string | null
  posisi: string
  no_perjalanan: string | null
}

export interface GaDetail {
  id: number
  ada_foto: boolean
  jenis: string | null
  gerbang_masuk: string | null
  gerbang_keluar: string | null
  alamat: string | null
  biaya: number | null
  no_bukti: string | null
  posisi: string
}
