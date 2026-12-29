// Pencarian baris di detail Costing / BOM (kotak cari di atas tabel, seperti kotak cari di halaman detail NDS).

import type { BomDetail, BomRow, CostingDetail } from './types'

interface CostingSearchableRow {
  content: string | null
  set: string | null
  description: string | null
  unit: string | null
  supplier?: string | null
}

/** Baris Costing yang cocok dengan pencarian (content, set, description, supplier, unit). */
export function costingRowMatches(row: CostingSearchableRow, searchWords: string): boolean {
  if (!searchWords) return true
  return [row.content, row.set, row.description, row.supplier, row.unit].join(' ').toLowerCase().includes(searchWords)
}

/** Baris BOM yang cocok dengan pencarian (content, shell, rule, color, size, item, destinasi, supplier). */
export function bomRowMatches(row: BomRow, searchWords: string): boolean {
  if (!searchWords) return true
  return [row.content, row.shell, row.parts, row.rule, row.color, row.size, row.item, row.destination, row.supplier]
    .join(' ')
    .toLowerCase()
    .includes(searchWords)
}

/** Jumlah baris yang cocok dengan pencarian di semua tabel Costing (angka di tab). */
export function countCostingRows(costing: CostingDetail, searchWords: string): number {
  const materialRows = costing.categories.flatMap((category) => category.rows)
  return [...materialRows, ...costing.otherCost.rows].filter((row) => costingRowMatches(row, searchWords)).length
}

/** Jumlah baris BOM yang cocok dengan pencarian (angka di tab). */
export function countBomRows(bom: BomDetail, searchWords: string): number {
  return bom.sections.flatMap((section) => section.rows).filter((row) => bomRowMatches(row, searchWords)).length
}
