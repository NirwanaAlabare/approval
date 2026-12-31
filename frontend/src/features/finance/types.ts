// ---------------------------------------------------------------------------
// Bentuk data yang dipakai di dalam aplikasi React (camelCase, mudah dibaca).
// ---------------------------------------------------------------------------

/** Jumlah dalam satu mata uang. */
export interface CurrencyTotal {
  currency: string
  total: number
}

/** Satu dokumen Finance (Payment Voucher, Bank, Petty Cash, ...) yang menunggu approval: satu baris antrean. */
export interface FinanceDocument {
  /** Kunci dokumen untuk detail, approve dan cancel (nomor dokumen, atau "Tipe|nomor" di antrean berisi beberapa tipe). */
  number: string
  /** Nomor yang ditampilkan ke approver. */
  displayNumber: string
  /** Jenis dokumen di dalam antrean ini, misalnya tipe PV "CBD" atau referensi bank "None". */
  type: string
  /** Tanggal dokumen, format "YYYY-MM-DD". */
  date: string | null
  /** Supplier atau customer; kosong kalau dokumennya tidak punya. */
  party: string
  description: string
  /** Nomor lain di dalam dokumen (invoice, PO, bank, ...), tampil kecil dan ikut dicari. */
  references: string[]
  createdBy: string
  /** Format "YYYY-MM-DD HH:MM:SS". */
  createdAt: string | null
  /** Sejak kapan dokumen menunggu approval ini (format "YYYY-MM-DD HH:MM:SS"), untuk label lama menunggu. */
  waitingSince: string | null
  /** Total per mata uang, urut kode mata uang. */
  totals: CurrencyTotal[]
  /** Payment voucher: tanggal jatuh tempo ("YYYY-MM-DD"); null untuk dokumen lain. */
  dueDate: string | null
}

/** Cara menampilkan nilai: teks, tanggal ("YYYY-MM-DD"), tanggal dan jam, atau angka (rata kanan). */
export type FinanceValueKind = 'text' | 'date' | 'datetime' | 'amount'

/** Satu isian data kepala dokumen, urut seperti di halaman PHP-nya. */
export interface FinanceFact {
  label: string
  value: string
  kind: FinanceValueKind
}

export interface FinanceColumn {
  key: string
  label: string
  kind: FinanceValueKind
}

/** Nilai satu sel: teks atau angka. */
export type FinanceCellValue = string | number | null

/** Satu tabel baris dokumen (jurnal, BPB, ...): kolomnya dikirim backend, sama dengan tabel di halaman PHP. */
export interface FinanceTable {
  title: string
  columns: FinanceColumn[]
  lines: Record<string, FinanceCellValue>[]
}

/** Satu baris di bawah tabel (Subtotal, PPN, Total, ...). `isMain` = total yang disetujui. */
export interface FinanceSummaryLine {
  label: string
  currency: string
  amount: number
  isMain: boolean
}

/** Satu dokumen lengkap untuk detail. */
export interface FinanceDocumentDetail {
  number: string
  status: string
  facts: FinanceFact[]
  tables: FinanceTable[]
  summary: FinanceSummaryLine[]
}

export type FinanceAction = 'approve' | 'cancel'

/** Hasil approve/cancel untuk satu dokumen. `number` sudah berupa nomor tampilan. */
export interface FinanceActionResult {
  number: string
  succeeded: boolean
  message: string
}

/** Hasil satu kali menekan Approve atau Cancel (bisa banyak dokumen sekaligus). */
export interface FinanceActionOutcome {
  action: FinanceAction
  results: FinanceActionResult[]
}

// ---------------------------------------------------------------------------
// Bentuk data persis seperti yang dikirim backend Go (snake_case).
// Hanya dipakai di folder api/, lalu langsung diubah ke bentuk di atas.
// ---------------------------------------------------------------------------

export interface FinanceDocumentFromBackend {
  number: string
  display_number: string
  type: string
  date: string | null
  party: string
  description: string
  references: string[] | null
  created_by: string
  created_date: string | null
  waiting_since: string | null
  totals: CurrencyTotal[] | null
  due_date: string | null
}

export interface FinanceDocumentsResponseFromBackend {
  message: string
  data: FinanceDocumentFromBackend[]
}

export interface FinanceDocumentDetailResponseFromBackend {
  message: string
  data: {
    number: string
    status: string
    facts: FinanceFact[] | null
    tables: { title: string; columns: FinanceColumn[] | null; lines: Record<string, FinanceCellValue>[] | null }[] | null
    summary: { label: string; currency: string; amount: number; is_main: boolean }[] | null
  }
}

export interface FinanceActionResponseFromBackend {
  message: string
  success_count: number
  failed_count: number
  data: { number: string; success: boolean; message: string }[]
}
