import { formatFinanceValue } from '../financeFormat'
import type { FinanceSummaryLine, FinanceTable } from '../types'

/**
 * Satu tabel baris dokumen dengan kolom dari backend (sama dengan tabel di halaman PHP-nya). Kolom pertama tebal; di
 * HP tiap baris jadi satu kartu dengan isi berlabel satu per baris, seperti tabel PO di FTR. Di layar lebar tabel boleh
 * lebih lebar dari panel (digeser ke samping, seperti DataTable di halaman PHP) supaya teks pendek tidak terlipat.
 */
export function FinanceLinesTable({ table }: { table: FinanceTable }) {
  const [firstColumn, ...otherColumns] = table.columns

  return (
    <div className="table-wrapper is-card fin-lines-card">
      <table className="data-table is-compact ftr-line-table fin-line-table">
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column.key} className={column.kind === 'amount' ? 'column-number' : undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.lines.map((line, index) => (
            <tr key={index}>
              {firstColumn && (
                <td className="column-po">
                  <b>{formatFinanceValue(line[firstColumn.key], firstColumn.kind)}</b>
                </td>
              )}
              {otherColumns.map((column) =>
                column.kind === 'amount' ? (
                  <td key={column.key} className="column-number nowrap" data-label={column.label}>
                    <span className="ftr-amount">{formatFinanceValue(line[column.key], column.kind)}</span>
                  </td>
                ) : (
                  <TextCell
                    key={column.key}
                    label={column.label}
                    text={formatFinanceValue(line[column.key], column.kind)}
                  />
                ),
              )}
            </tr>
          ))}
          {table.lines.length === 0 && (
            <tr>
              <td colSpan={Math.max(table.columns.length, 1)} className="muted">
                No lines.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/** Teks sepanjang ini atau lebih dilipat dengan lebar tetap; yang lebih pendek tetap satu baris. */
const LONG_TEXT_LENGTH = 32

/** Sel teks: teks pendek tidak dilipat, teks panjang (keterangan) dilipat supaya tabel tidak terlalu lebar. */
function TextCell({ label, text }: { label: string; text: string }) {
  const className = text.length >= LONG_TEXT_LENGTH ? 'ftr-amount fin-long-text' : 'ftr-amount'
  return (
    <td className="is-text" data-label={label}>
      <span className={className}>{text}</span>
    </td>
  )
}

/** Baris di bawah tabel (Subtotal, PPN, Total, ...), seperti bagian bawah detail di halaman PHP. */
export function FinanceSummaryTable({ summary }: { summary: FinanceSummaryLine[] }) {
  return (
    <div className="table-wrapper is-card">
      <table className="data-table is-compact mkt-detail-table mkt-summary-table fin-summary-table">
        <tbody>
          {summary.map((line) => (
            <tr key={line.label} className={line.isMain ? 'is-main' : undefined}>
              <th scope="row">{line.label}</th>
              <td className="column-number nowrap">
                {line.currency && <span className="currency-code">{line.currency}</span>}
                {formatFinanceValue(line.amount, 'amount')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
