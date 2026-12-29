import type { ReactNode } from 'react'

import { formatDate } from '@/features/approval'

import { costingRowMatches as rowMatches } from '../detailSearch'
import { useShowsDetailTables } from '../hooks/useShowsDetailTables'
import { formatCmPrice, formatFixed, formatPrice, formatTrimmed, toTitleCase } from '../marketingFormatters'
import type { CostingCategory, CostingDetail, CostingMaterialRow, CostingOtherCostRow } from '../types'
import {
  CardValue,
  CardValues,
  DetailBlock,
  EmptyLine,
  Labeled,
  MaterialName,
  RowCard,
  RowCards,
  Stack,
  TotalCard,
} from './DetailParts'

/** Teks NDS untuk isian kosong. */
const EMPTY = '-'

function textOrDash(value: string | null | undefined): string {
  return value?.trim() ? value : EMPTY
}

/** Teks nama dalam Title Case, seperti kolom ber-class mkt-tc di halaman detail Costing NDS. */
function titleOrDash(value: string | null | undefined): string {
  return toTitleCase(textOrDash(value))
}

/** Teks nama dalam Title Case, atau null kalau kosong (keterangan kecil yang kosong tidak ditampilkan). */
function titleOrNull(value: string | null | undefined): string | null {
  return value?.trim() ? toTitleCase(value) : null
}

/** Unit di belakang angka, misalnya "1.2800 PCS"; kosong = tanpa unit. */
function withUnit(value: string, unit: string | null): string {
  return unit?.trim() ? `${value} ${unit}` : value
}

/**
 * Tab "Cost sheet": kategori Fabric, Accessories Sewing, Accessories Packing, Manufacturing dan Other Cost dengan angka
 * sama dengan halaman detail Costing NDS. Kolom NDS digabung per kelompok (Price, Usage, Cost / pc, BOM) supaya tabel
 * muat tanpa digeser; di HP satu kartu per baris. Saat mencari, baris yang tidak cocok disembunyikan; total tetap
 * total semua baris (seperti NDS).
 */
export function CostingCostSheet({ costing, searchWords }: { costing: CostingDetail; searchWords: string }) {
  const showsTables = useShowsDetailTables()
  const blocks = costing.categories
    .map((category) => ({ category, rows: category.rows.filter((row) => rowMatches(row, searchWords)) }))
    .filter(({ rows }) => !searchWords || rows.length > 0)
  const otherRows = costing.otherCost.rows.filter((row) => rowMatches(row, searchWords))
  const showsOtherCost = !searchWords || otherRows.length > 0

  if (blocks.length === 0 && !showsOtherCost) {
    return <p className="muted mkt-detail-empty">Nothing matches “{searchWords}”.</p>
  }

  return (
    <div className="mkt-detail-blocks">
      {blocks.map(({ category, rows }) => (
        <DetailBlock
          key={category.name}
          title={category.name}
          count={category.rows.length}
          aside={<CategoryTotal total={category.total} />}
          isPlain={!showsTables || rows.length === 0}
        >
          {rows.length === 0 ? (
            <EmptyLine>No items.</EmptyLine>
          ) : showsTables ? (
            <MaterialTable rows={rows} total={category.total} />
          ) : (
            <MaterialCards rows={rows} total={category.total} />
          )}
        </DetailBlock>
      ))}

      {showsOtherCost && (
        <DetailBlock
          title="Other Cost"
          count={costing.otherCost.rows.length}
          aside={
            <>
              Total <b>IDR {formatFixed(costing.otherCost.total.valueIdr, 7)}</b> · G&amp;A{' '}
              <b>IDR {formatFixed(costing.otherCost.ga.valueIdr, 7)}</b>
            </>
          }
          isPlain={!showsTables || otherRows.length === 0}
        >
          {otherRows.length === 0 ? (
            <EmptyLine>No items.</EmptyLine>
          ) : showsTables ? (
            <OtherCostTable rows={otherRows} otherCost={costing.otherCost} />
          ) : (
            <OtherCostCards rows={otherRows} otherCost={costing.otherCost} />
          )}
        </DetailBlock>
      )}
    </div>
  )
}

function CategoryTotal({ total }: { total: CostingCategory['total'] }) {
  return (
    <>
      Total <b>IDR {formatFixed(total.valueIdr, 2)}</b> · USD {formatFixed(total.valueUsd, 4)} · BOM{' '}
      <b>{formatFixed(total.value, 2)}</b>
    </>
  )
}

/** Content (Title Case seperti NDS) dengan set, supplier dan deskripsi di bawahnya. */
function CostingMaterialName({ row }: { row: CostingMaterialRow }) {
  const supplier = titleOrNull(row.supplier)
  const description = titleOrNull(row.description)
  return (
    <MaterialName
      name={titleOrDash(row.content)}
      chip={row.set?.trim() ? row.set : null}
      details={[
        supplier && <Labeled label="Supplier">{supplier}</Labeled>,
        description && <Labeled label="Desc">{description}</Labeled>,
      ]}
    />
  )
}

/** Angka satu baris Costing seperti NDS (Price 2 desimal, Price PX USD 4, Cons 4, Value IDR 2, Value USD 4). */
function materialValues(row: CostingMaterialRow) {
  return {
    price: `${textOrDash(row.currency)} ${formatFixed(row.price ?? 0, 2)}`,
    priceIdr: `px IDR ${formatFixed(row.priceIdr ?? 0, 2)}`,
    priceUsd: `px USD ${formatFixed(row.priceUsd ?? 0, 4)}`,
    cons: withUnit(formatFixed(row.cons ?? 0, 4), row.unit),
    allowance: `Allow ${formatFixed(row.allowance ?? 0, 2)}%`,
    valueIdr: `IDR ${formatFixed(row.valueIdr ?? 0, 2)}`,
    valueUsd: `USD ${formatFixed(row.valueUsd ?? 0, 4)}`,
    percent: `${formatFixed(row.percent ?? 0, 2)}%`,
    qtyBom: `Qty ${formatFixed(row.qtyBom ?? 0, 0)}`,
    value: formatFixed(row.value ?? 0, 2),
  }
}

function MaterialTable({ rows, total }: { rows: CostingMaterialRow[]; total: CostingCategory['total'] }) {
  return (
    <table className="data-table is-compact mkt-detail-table mkt-grouped-table">
      <thead>
        <tr>
          <th className="mkt-column-no">No</th>
          <th>Material</th>
          <th className="column-number">Price</th>
          <th className="column-number">Usage</th>
          <th className="column-number">Cost / pc</th>
          <th className="column-number">BOM</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const values = materialValues(row)
          return (
            <tr key={row.no}>
              <td className="mkt-column-no">{row.no}</td>
              <td>
                <CostingMaterialName row={row} />
              </td>
              <td className="column-number">
                <Stack main={values.price} details={[values.priceIdr, values.priceUsd]} />
              </td>
              <td className="column-number">
                <Stack main={values.cons} details={[values.allowance]} />
              </td>
              <td className="column-number">
                <Stack main={values.valueIdr} details={[values.valueUsd, `${values.percent} of cost`]} />
              </td>
              <td className="column-number">
                <Stack main={values.value} details={[values.qtyBom]} />
              </td>
            </tr>
          )
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4}>TOTAL</td>
          <td className="column-number">
            <Stack main={`IDR ${formatFixed(total.valueIdr, 2)}`} details={[`USD ${formatFixed(total.valueUsd, 4)}`]} />
          </td>
          <td className="column-number">
            <Stack main={formatFixed(total.value, 2)} details={[`Qty ${formatFixed(total.qtyBom, 0)}`]} />
          </td>
        </tr>
      </tfoot>
    </table>
  )
}

function MaterialCards({ rows, total }: { rows: CostingMaterialRow[]; total: CostingCategory['total'] }) {
  return (
    <RowCards>
      {rows.map((row) => {
        const values = materialValues(row)
        return (
          <RowCard key={row.no} no={row.no} title={<CostingMaterialName row={row} />}>
            <CardValues>
              <CardValue label="Price" main={values.price} details={[values.priceIdr, values.priceUsd]} />
              <CardValue label="Usage" main={values.cons} details={[values.allowance]} />
              <CardValue
                label="Cost / pc"
                main={values.valueIdr}
                details={[`${values.valueUsd} · ${values.percent}`]}
              />
              <CardValue label="BOM" main={values.value} details={[values.qtyBom]} />
            </CardValues>
          </RowCard>
        )
      })}
      <TotalCard
        label="TOTAL"
        main={`IDR ${formatFixed(total.valueIdr, 2)}`}
        details={`USD ${formatFixed(total.valueUsd, 4)} · Qty ${formatFixed(total.qtyBom, 0)} · BOM ${formatFixed(total.value, 2)}`}
      />
    </RowCards>
  )
}

/** Content Other Cost dengan set dan keterangan biaya (NDS: kolom "Cons") di bawahnya. */
function OtherCostName({ row }: { row: CostingOtherCostRow }) {
  const description = titleOrNull(row.description)
  return (
    <MaterialName
      name={titleOrDash(row.content)}
      chip={row.set?.trim() ? row.set : null}
      details={[description && <Labeled label="Cons">{description}</Labeled>]}
    />
  )
}

/** Angka Other Cost seperti NDS: Value IDR / USD 7 desimal. */
function otherCostValues(row: CostingOtherCostRow) {
  return {
    unit: textOrDash(row.unit),
    allowance: `Allow ${formatFixed(row.allowance ?? 0, 2)}%`,
    valueIdr: `IDR ${formatFixed(row.valueIdr ?? 0, 7)}`,
    valueUsd: `USD ${formatFixed(row.valueUsd ?? 0, 7)}`,
    percent: `${formatFixed(row.percent ?? 0, 2)}%`,
  }
}

type OtherCost = CostingDetail['otherCost']

function OtherCostTable({ rows, otherCost }: { rows: CostingOtherCostRow[]; otherCost: OtherCost }) {
  return (
    <table className="data-table is-compact mkt-detail-table mkt-grouped-table">
      <thead>
        <tr>
          <th className="mkt-column-no">No</th>
          <th>Item</th>
          <th className="column-number">Usage</th>
          <th className="column-number">Value</th>
          <th className="column-number">%</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const values = otherCostValues(row)
          return (
            <tr key={row.no}>
              <td className="mkt-column-no">{row.no}</td>
              <td>
                <OtherCostName row={row} />
              </td>
              <td className="column-number">
                <Stack main={values.unit} details={[values.allowance]} />
              </td>
              <td className="column-number">
                <Stack main={values.valueIdr} details={[values.valueUsd]} />
              </td>
              <td className="column-number">
                <Stack main={values.percent} />
              </td>
            </tr>
          )
        })}
      </tbody>
      <tfoot>
        {[
          { label: 'TOTAL', amounts: otherCost.total },
          { label: 'G&A', amounts: otherCost.ga },
        ].map(({ label, amounts }) => (
          <tr key={label}>
            <td colSpan={3}>{label}</td>
            <td className="column-number">
              <Stack
                main={`IDR ${formatFixed(amounts.valueIdr, 7)}`}
                details={[`USD ${formatFixed(amounts.valueUsd, 7)}`]}
              />
            </td>
            <td className="column-number">
              <Stack main={`${formatFixed(amounts.percent, 2)}%`} />
            </td>
          </tr>
        ))}
      </tfoot>
    </table>
  )
}

function OtherCostCards({ rows, otherCost }: { rows: CostingOtherCostRow[]; otherCost: OtherCost }) {
  return (
    <RowCards>
      {rows.map((row) => {
        const values = otherCostValues(row)
        return (
          <RowCard key={row.no} no={row.no} title={<OtherCostName row={row} />}>
            <CardValues>
              <CardValue label="Usage" main={values.unit} details={[values.allowance]} />
              <CardValue label="Value" main={values.valueIdr} details={[`${values.valueUsd} · ${values.percent}`]} />
            </CardValues>
          </RowCard>
        )
      })}
      {[
        { label: 'TOTAL', amounts: otherCost.total },
        { label: 'G&A', amounts: otherCost.ga },
      ].map(({ label, amounts }) => (
        <TotalCard
          key={label}
          label={label}
          main={`IDR ${formatFixed(amounts.valueIdr, 7)}`}
          details={`USD ${formatFixed(amounts.valueUsd, 7)} · ${formatFixed(amounts.percent, 2)}%`}
        />
      ))}
    </RowCards>
  )
}

/**
 * Tab "Summary": angka utama, Buyer & Product, Price & Currency, dan ringkasan Total Cost / Balance Other Cost / VAT /
 * Profit, sama dengan bagian atas dan bawah halaman detail Costing NDS.
 */
export function CostingSummary({ costing: detail }: { costing: CostingDetail }) {
  const { costing, summary } = detail
  const unit = costing.unit || 'PCS'

  return (
    <div className="mkt-detail-blocks">
      <div className="mkt-kpis">
        <Kpi label="Qty planned" value={formatFixed(costing.qtyPlanned ?? 0, 0)} unit={unit} />
        <Kpi label="SMV" value={formatTrimmed(costing.smv ?? 0, 3)} unit="Min" />
        <Kpi label="VAT" value={formatFixed(costing.vatPercent ?? 0, 2)} unit="%" />
        <Kpi
          label="Confirm price"
          value={formatPrice(summary.confirmPrice, summary.confirmCurrency)}
          unit={summary.confirmCurrency ?? ''}
          isHighlight
        />
      </div>

      <DetailBlock title="Buyer & product">
        <dl className="mkt-values">
          <Value label="Buyer name">{titleOrDash(costing.buyerName)}</Value>
          <Value label="Buyer code">{textOrDash(costing.buyerCode)}</Value>
          <Value label="Brand">{titleOrDash(costing.brand)}</Value>
          <Value label="Style">{textOrDash(costing.style)}</Value>
          <Value label="Season">{titleOrDash(costing.season)}</Value>
          <Value label="Product type">{textOrDash(costing.productType)}</Value>
          <Value label="Unit">{unit}</Value>
          <Value label="Product items">
            {costing.productItems.length > 0 ? (
              <span className="mkt-chips">
                {costing.productItems.map((item, index) => (
                  <span key={`${item.name}-${index}`} className="mkt-chip">
                    {item.name}
                    {item.set && <small>{item.set}</small>}
                  </span>
                ))}
              </span>
            ) : (
              textOrDash(costing.productItemName)
            )}
          </Value>
          <Value label="Marketing order">{titleOrDash(costing.marketingOrder)}</Value>
          <Value label="Costing date">{formatDate(costing.costingDate)}</Value>
          <Value label="Sales order">{costing.salesOrder?.soNo ?? EMPTY}</Value>
          <Value label="Notes" isWide>
            {textOrDash(costing.notes)}
          </Value>
        </dl>
      </DetailBlock>

      <DetailBlock title="Price & currency">
        <dl className="mkt-values">
          <Value label="Currency">{textOrDash(costing.currency)}</Value>
          <Value label="Rate to IDR">{formatFixed(costing.rateToIdr ?? 0, 2)}</Value>
          <Value label="Rate from IDR">{formatFixed(costing.rateFromIdr ?? 0, 2)}</Value>
          <Value label="CM price (USD)">{formatCmPrice(costing.cmPriceUsd)}</Value>
        </dl>
      </DetailBlock>

      <DetailBlock title="Cost summary">
        <table className="data-table is-compact mkt-detail-table mkt-summary-table">
          <thead>
            <tr>
              <th />
              <th className="column-number">Value IDR</th>
              <th className="column-number">Value USD</th>
            </tr>
          </thead>
          <tbody>
            <SummaryRow label="TOTAL COST" idr={summary.totalCostIdr} usd={summary.totalCostUsd} />
            <SummaryRow label="BALANCE OTHER COST" idr={summary.balanceOtherIdr} usd={summary.balanceOtherUsd} />
            <SummaryRow
              label="VAT"
              rate={`${formatFixed(summary.vatPercent, 2)}%`}
              idr={summary.vatIdr}
              usd={summary.vatUsd}
            />
            <SummaryRow
              label="PROFIT"
              rate={`${formatTrimmed(summary.profitPercent, 2)}%`}
              idr={summary.profitIdr}
              usd={summary.profitUsd}
            />
          </tbody>
        </table>
      </DetailBlock>
    </div>
  )
}

function SummaryRow({ label, rate, idr, usd }: { label: string; rate?: string; idr: number; usd: number }) {
  return (
    <tr>
      <th scope="row">
        {label} {rate && <span className="mkt-summary-rate">{rate}</span>}
      </th>
      <td className="column-number">{formatFixed(idr, 7)}</td>
      <td className="column-number">{formatFixed(usd, 7)}</td>
    </tr>
  )
}

/** Satu kotak angka utama (Qty planned, SMV, VAT, Confirm price). */
export function Kpi({
  label,
  value,
  unit,
  isHighlight = false,
}: {
  label: string
  value: string
  unit?: string
  isHighlight?: boolean
}) {
  return (
    <div className={isHighlight ? 'mkt-kpi is-highlight' : 'mkt-kpi'}>
      <small>{label}</small>
      <b>
        {value} {unit && <em>{unit}</em>}
      </b>
    </div>
  )
}

/** Satu isian di kotak keterangan (label di atas, nilai di bawah). */
export function Value({ label, isWide = false, children }: { label: string; isWide?: boolean; children: ReactNode }) {
  return (
    <div className={isWide ? 'is-wide' : undefined}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}
