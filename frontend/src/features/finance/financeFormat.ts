// Fungsi bantu teks untuk daftar dan detail Finance (dipisah dari komponen supaya fast refresh tetap jalan).

import { formatAmount, formatDate, formatDateTime } from '@/features/approval'

import type { FinanceApprovalDefinition } from './financeApprovals'
import type { FinanceCellValue, FinanceDocument, FinanceValueKind } from './types'

/** Nilai dari backend sebagai teks, sesuai jenisnya; nilai kosong jadi "-". */
export function formatFinanceValue(value: FinanceCellValue, kind: FinanceValueKind): string {
  if (value === null || value === '') return '-'
  if (kind === 'amount') return formatAmount(typeof value === 'number' ? value : Number(value))
  if (kind === 'date') return formatDate(String(value))
  if (kind === 'datetime') return formatDateTime(String(value))
  return String(value)
}

/** Sama dengan halaman PHP: jatuh tempo hari ini atau sudah lewat = merah, tinggal 7 hari = kuning. */
export type DueSeverity = 'overdue' | 'due-soon' | 'later'

function todayText(daysFromToday = 0) {
  const day = new Date()
  day.setDate(day.getDate() + daysFromToday)
  const month = String(day.getMonth() + 1).padStart(2, '0')
  return `${day.getFullYear()}-${month}-${String(day.getDate()).padStart(2, '0')}`
}

export function getDueSeverity(dueDate: string | null): DueSeverity {
  if (!dueDate) return 'later'
  if (dueDate <= todayText()) return 'overdue'
  if (dueDate <= todayText(7)) return 'due-soon'
  return 'later'
}

/** Pihak, tipe (di antrean bertab), keterangan dan nomor lain dalam satu baris. */
export function describeFinanceDocument(approval: FinanceApprovalDefinition, document: FinanceDocument): string {
  return [
    approval.typeTabs.length > 0 ? document.type : '',
    document.party,
    document.description,
    document.references.join(', '),
  ]
    .filter(Boolean)
    .join(' · ')
}
