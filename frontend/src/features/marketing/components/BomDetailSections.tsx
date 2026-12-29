import { bomRowMatches as rowMatches } from '../detailSearch'
import { useShowsDetailTables } from '../hooks/useShowsDetailTables'
import { formatFixed, formatTrimmed } from '../marketingFormatters'
import type { BomDetail, BomRow, BomSection } from '../types'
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
/** Color / size / destinasi yang berlaku untuk semua (NDS: "Semua"). */
const ALL = 'All'

function textOrDash(value: string | null | undefined): string {
  return value?.trim() ? value : EMPTY
}

/** Isian yang kosong (null, '' atau "-" dari NDS) tidak ditulis sebagai keterangan kecil. */
function textOrNull(value: string | null | undefined): string | null {
  const text = value?.trim()
  return text && text !== EMPTY ? text : null
}

/** Unit di belakang angka, misalnya "167 M"; unit kosong = tanpa unit. */
function withUnit(value: string, unit: string | null): string {
  const unitText = textOrNull(unit)
  return unitText ? `${value} ${unitText}` : value
}

/** Harga BOM seperti NDS: 3 desimal, kosong = "-". */
function formatBomPrice(value: number | null): string {
  return value === null ? EMPTY : formatFixed(value, 3)
}

/** Cons seperti NDS: sampai 4 desimal tanpa nol di belakang, kosong = "-". */
function formatCons(value: number | null): string {
  return value === null ? EMPTY : formatTrimmed(value, 4)
}

/**
 * Satu baris BOM NDS (satu shell / rule, sel "Shell" dan "Rule BOM" yang digabung): item, supplier, cons, loss % dan
 * harga sama untuk semua color / size-nya.
 */
interface BomLine {
  first: BomRow
  rows: BomRow[]
}

/** Satu content (sel "No" dan "Content" NDS yang digabung): satu atau beberapa baris BOM. */
interface BomMaterial {
  first: BomRow
  lines: BomLine[]
}

/** Baris tabel NDS dikelompokkan menurut sel gabungannya: content, lalu baris BOM. */
function groupRows(section: BomSection): BomMaterial[] {
  const materials: BomMaterial[] = []
  for (const row of section.rows) {
    const startsMaterial = section.charge || row.contentSpan > 0 || materials.length === 0
    if (startsMaterial) materials.push({ first: row, lines: [] })
    const material = materials[materials.length - 1]
    if (startsMaterial || row.ruleSpan > 0) material.lines.push({ first: row, rows: [] })
    material.lines[material.lines.length - 1].rows.push(row)
  }
  return materials
}

/** Hanya baris yang cocok dengan pencarian; baris BOM / content tanpa baris yang cocok ikut hilang. */
function filterMaterials(materials: BomMaterial[], searchWords: string): BomMaterial[] {
  if (!searchWords) return materials
  return materials
    .map((material) => ({
      ...material,
      lines: material.lines
        .map((line) => ({ ...line, rows: line.rows.filter((row) => rowMatches(row, searchWords)) }))
        .filter((line) => line.rows.length > 0),
    }))
    .filter((material) => material.lines.length > 0)
}

/** true = item / supplier sama untuk semua baris BOM satu content, jadi cukup ditulis sekali di bawah content. */
function isSharedByLines(material: BomMaterial, key: 'item' | 'supplier'): boolean {
  return material.lines.every((line) => line.first[key] === material.lines[0].first[key])
}

/** Item dan supplier di bawah nama content (kalau sama untuk semua baris BOM-nya). */
function sharedDetails(material: BomMaterial) {
  const { item, supplier } = material.lines[0].first
  return [
    isSharedByLines(material, 'item') && textOrNull(item),
    isSharedByLines(material, 'supplier') && textOrNull(supplier) && (
      <Labeled label="Supplier">{textOrNull(supplier)}</Labeled>
    ),
  ]
}

/** Isian satu baris BOM: shell, rule, item / supplier (kalau berbeda antar baris BOM), cons, loss dan harga. */
function lineDetails(material: BomMaterial, line: BomLine) {
  const row = line.first
  return {
    shell: [textOrDash(row.shell), textOrNull(row.parts)].filter(Boolean).join(' · '),
    details: [
      textOrNull(row.rule),
      !isSharedByLines(material, 'item') && textOrNull(row.item) && (
        <Labeled label="Item">{textOrNull(row.item)}</Labeled>
      ),
      !isSharedByLines(material, 'supplier') && textOrNull(row.supplier) && (
        <Labeled label="Supplier">{textOrNull(row.supplier)}</Labeled>
      ),
      `Cons ${withUnit(formatCons(row.cons), row.unit)} · Loss ${formatFixed(row.loss ?? 0, 0)}%`,
      `Price ${formatBomPrice(row.price)}`,
      `Costing ${formatBomPrice(row.priceCosting)} ${row.currency ?? ''}`.trim(),
    ],
  }
}

/** Color dan size satu baris (NDS: "Semua" kalau kosong), destinasi di bawahnya. */
function colorSizeOf(row: BomRow) {
  return {
    label: `${row.color ?? ALL} · ${row.size ?? ALL}`,
    // Destinasi '' tampil kosong di NDS; null = semua destinasi.
    destination: row.destination === '' ? null : `Destination ${row.destination ?? ALL}`,
  }
}

/** Qty satu color / size seperti NDS: Orig qty, Qty req (2 desimal), Loss value (2 desimal), Total qty req. */
function quantitiesOf(row: BomRow) {
  return {
    total: withUnit(formatFixed(row.total ?? 0, 0), row.unit),
    origReq: `Orig ${formatFixed(row.orig ?? 0, 0)} · Req ${formatFixed(row.req ?? 0, 2)}`,
    loss: `Loss ${formatFixed(row.lossValue ?? 0, 2)}`,
  }
}

/**
 * Tab "Materials": satu blok per bagian BOM (bahan, Manufacturing, Other Cost) dengan angka sama dengan halaman detail
 * BOM NDS. Di PC / tablet tabel 6 kolom: content dan baris BOM (shell, rule, cons, loss, harga) digabung seperti NDS,
 * lalu satu baris per color / size. Di HP satu kartu per content. Saat mencari, hanya color / size yang cocok tampil;
 * total tetap total semua baris.
 */
export function BomMaterials({ bom, searchWords }: { bom: BomDetail; searchWords: string }) {
  const showsTables = useShowsDetailTables()
  const blocks = bom.sections
    .map((section) => ({ section, materials: filterMaterials(groupRows(section), searchWords) }))
    .filter(({ materials }) => !searchWords || materials.length > 0)

  if (blocks.length === 0) {
    return (
      <p className="muted mkt-detail-empty">
        {searchWords ? `Nothing matches “${searchWords}”.` : 'This BOM has no materials yet.'}
      </p>
    )
  }

  return (
    <div className="mkt-detail-blocks">
      {blocks.map(({ section, materials }) => (
        <DetailBlock
          key={section.label}
          title={section.label}
          count={section.rows.length}
          aside={
            <>
              Total <b>{formatFixed(section.value, 2)}</b>
            </>
          }
          isPlain={!showsTables || materials.length === 0}
        >
          {materials.length === 0 ? (
            <EmptyLine>No items.</EmptyLine>
          ) : section.charge ? (
            showsTables ? (
              <ChargeTable section={section} materials={materials} />
            ) : (
              <ChargeCards section={section} materials={materials} />
            )
          ) : showsTables ? (
            <MaterialTable section={section} materials={materials} />
          ) : (
            <MaterialCards section={section} materials={materials} />
          )}
        </DetailBlock>
      ))}

      <div className="mkt-grand-total">
        <span>Total value</span>
        <b>{formatFixed(bom.totalValue, 2)}</b>
      </div>
    </div>
  )
}

function MaterialTable({ section, materials }: { section: BomSection; materials: BomMaterial[] }) {
  return (
    <table className="data-table is-compact mkt-detail-table mkt-grouped-table mkt-bom-table">
      <thead>
        <tr>
          <th className="mkt-column-no">No</th>
          <th>Material</th>
          <th>Shell · Rule</th>
          <th>Color · Size</th>
          <th className="column-number">Qty</th>
          <th className="column-number">Value</th>
        </tr>
      </thead>
      <tbody>
        {materials.map((material, materialIndex) => {
          const materialSpan = material.lines.reduce((count, line) => count + line.rows.length, 0)
          return material.lines.map((line, lineIndex) => {
            const lineInfo = lineDetails(material, line)
            return line.rows.map((row, rowIndex) => {
              const colorSize = colorSizeOf(row)
              const quantities = quantitiesOf(row)
              const startsMaterial = lineIndex === 0 && rowIndex === 0
              return (
                <tr key={`${materialIndex}-${lineIndex}-${rowIndex}`}>
                  {startsMaterial && (
                    <>
                      <td className="mkt-column-no mkt-merged" rowSpan={materialSpan}>
                        {material.first.no ?? ''}
                      </td>
                      <td className="mkt-merged" rowSpan={materialSpan}>
                        <MaterialName name={textOrDash(material.first.content)} details={sharedDetails(material)} />
                      </td>
                    </>
                  )}
                  {rowIndex === 0 && (
                    <td className="mkt-merged mkt-bom-line-cell" rowSpan={line.rows.length}>
                      <Stack main={lineInfo.shell} details={lineInfo.details} />
                    </td>
                  )}
                  <td>
                    <Stack main={colorSize.label} details={[colorSize.destination]} />
                  </td>
                  <td className="column-number">
                    <Stack main={quantities.total} details={[quantities.origReq, quantities.loss]} />
                  </td>
                  <td className="column-number">
                    <Stack main={formatFixed(row.value ?? 0, 2)} />
                  </td>
                </tr>
              )
            })
          })
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={5}>TOTAL {section.label.toUpperCase()}</td>
          <td className="column-number">{formatFixed(section.value, 2)}</td>
        </tr>
      </tfoot>
    </table>
  )
}

function MaterialCards({ section, materials }: { section: BomSection; materials: BomMaterial[] }) {
  return (
    <RowCards>
      {materials.map((material, materialIndex) => (
        <RowCard
          key={materialIndex}
          no={material.first.no ?? ''}
          title={<MaterialName name={textOrDash(material.first.content)} details={sharedDetails(material)} />}
        >
          {material.lines.map((line, lineIndex) => {
            const lineInfo = lineDetails(material, line)
            return (
              <div key={lineIndex} className="mkt-bom-line">
                <p className="mkt-bom-line-head">
                  <b>{lineInfo.shell}</b>
                  {lineInfo.details.filter(Boolean).map((detail, index) => (
                    <span key={index}>{detail}</span>
                  ))}
                </p>
                {line.rows.map((row, rowIndex) => {
                  const colorSize = colorSizeOf(row)
                  const quantities = quantitiesOf(row)
                  return (
                    <div key={rowIndex} className="mkt-bom-size">
                      <b>{colorSize.label}</b>
                      <b className="mkt-bom-size-value">{formatFixed(row.value ?? 0, 2)}</b>
                      <small>
                        {[colorSize.destination, quantities.origReq, quantities.loss].filter(Boolean).join(' · ')} →
                        Total <em>{quantities.total}</em>
                      </small>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </RowCard>
      ))}
      <TotalCard label={`TOTAL ${section.label.toUpperCase()}`} main={formatFixed(section.value, 2)} />
    </RowCards>
  )
}

/** Nama biaya (Manufacturing / Other Cost) dengan item dan supplier di bawahnya. */
function ChargeName({ row }: { row: BomRow }) {
  const supplier = textOrNull(row.supplier)
  return (
    <MaterialName
      name={textOrDash(row.content)}
      details={[textOrNull(row.item), supplier && <Labeled label="Supplier">{supplier}</Labeled>]}
    />
  )
}

/** Angka satu biaya seperti NDS: Qty/Pc, Total qty, Price, Price costing, Total price. */
function chargeValues(row: BomRow) {
  return {
    total: withUnit(formatFixed(row.total ?? 0, 0), row.unit),
    perPiece: `Qty/pc ${formatCons(row.cons)}`,
    value: formatFixed(row.value ?? 0, 2),
    price: `Price ${formatBomPrice(row.price)}`,
    priceCosting: `Costing ${formatBomPrice(row.priceCosting)} ${row.currency ?? ''}`.trim(),
  }
}

function ChargeTable({ section, materials }: { section: BomSection; materials: BomMaterial[] }) {
  const rows = materials.flatMap((material) => material.lines.flatMap((line) => line.rows))
  return (
    <table className="data-table is-compact mkt-detail-table mkt-grouped-table">
      <thead>
        <tr>
          <th className="mkt-column-no">No</th>
          <th>Charge</th>
          <th className="column-number">Qty</th>
          <th className="column-number">Value</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const values = chargeValues(row)
          return (
            <tr key={index}>
              <td className="mkt-column-no">{row.no ?? ''}</td>
              <td>
                <ChargeName row={row} />
              </td>
              <td className="column-number">
                <Stack main={values.total} details={[values.perPiece]} />
              </td>
              <td className="column-number">
                <Stack main={values.value} details={[values.price, values.priceCosting]} />
              </td>
            </tr>
          )
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3}>TOTAL {section.label.toUpperCase()}</td>
          <td className="column-number">{formatFixed(section.value, 2)}</td>
        </tr>
      </tfoot>
    </table>
  )
}

function ChargeCards({ section, materials }: { section: BomSection; materials: BomMaterial[] }) {
  const rows = materials.flatMap((material) => material.lines.flatMap((line) => line.rows))
  return (
    <RowCards>
      {rows.map((row, index) => {
        const values = chargeValues(row)
        return (
          <RowCard key={index} no={row.no ?? ''} title={<ChargeName row={row} />}>
            <CardValues>
              <CardValue label="Qty" main={values.total} details={[values.perPiece]} />
              <CardValue label="Value" main={values.value} details={[values.price, values.priceCosting]} />
            </CardValues>
          </RowCard>
        )
      })}
      <TotalCard label={`TOTAL ${section.label.toUpperCase()}`} main={formatFixed(section.value, 2)} />
    </RowCards>
  )
}

/**
 * Tab "Order breakdown": qty Sales Order per PO, destinasi, ship mode dan color, per size (NDS: Breakdown Order). Di PC
 * / tablet tabel (kolomnya sedikit), di HP satu kartu per baris dengan qty per size.
 */
export function BomOrderBreakdown({ bom }: { bom: BomDetail }) {
  const showsTables = useShowsDetailTables()
  const { breakdown } = bom
  if (breakdown.rows.length === 0) {
    return <p className="muted mkt-detail-empty">This worksheet has no order quantities yet.</p>
  }

  return (
    <div className="mkt-detail-blocks">
      <DetailBlock
        title="Breakdown order"
        count={breakdown.rows.length}
        aside={
          <>
            Total <b>{formatFixed(breakdown.grandTotal, 0)}</b>
          </>
        }
        isPlain={!showsTables}
      >
        {showsTables ? (
          <table className="data-table is-compact mkt-detail-table">
            <thead>
              <tr>
                <th className="column-center">No</th>
                <th>No PO</th>
                <th>Destination</th>
                <th>Ship mode</th>
                <th>Color</th>
                {breakdown.sizes.map((size) => (
                  <th key={size} className="column-number">
                    {size}
                  </th>
                ))}
                <th className="column-number">Total</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.rows.map((row) => (
                <tr key={row.no}>
                  <td className="column-center">{row.no}</td>
                  <td className="nowrap">{textOrDash(row.po)}</td>
                  <td>{textOrDash(row.destination)}</td>
                  <td>{textOrDash(row.shipMode)}</td>
                  <td>{textOrDash(row.color)}</td>
                  {row.qty.map((qty, index) => (
                    <td key={index} className="column-number">
                      {formatFixed(qty, 0)}
                    </td>
                  ))}
                  <td className="column-number is-value">{formatFixed(row.total, 0)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>TOTAL</td>
                {breakdown.totals.map((total, index) => (
                  <td key={index} className="column-number">
                    {formatFixed(total, 0)}
                  </td>
                ))}
                <td className="column-number">{formatFixed(breakdown.grandTotal, 0)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <RowCards>
            {breakdown.rows.map((row) => (
              <RowCard
                key={row.no}
                no={row.no}
                title={
                  <MaterialName
                    name={`PO ${textOrDash(row.po)}`}
                    details={[
                      <Labeled label="Color">{textOrDash(row.color)}</Labeled>,
                      <Labeled label="Destination">{textOrDash(row.destination)}</Labeled>,
                      <Labeled label="Ship mode">{textOrDash(row.shipMode)}</Labeled>,
                    ]}
                  />
                }
              >
                <dl className="mkt-size-values">
                  {breakdown.sizes.map((size, index) => (
                    <div key={size}>
                      <dt>{size}</dt>
                      <dd>{formatFixed(row.qty[index] ?? 0, 0)}</dd>
                    </div>
                  ))}
                  <div className="is-total">
                    <dt>Total</dt>
                    <dd>{formatFixed(row.total, 0)}</dd>
                  </div>
                </dl>
              </RowCard>
            ))}
            <TotalCard
              label="TOTAL"
              main={formatFixed(breakdown.grandTotal, 0)}
              details={breakdown.sizes
                .map((size, index) => `${size} ${formatFixed(breakdown.totals[index] ?? 0, 0)}`)
                .join(' · ')}
            />
          </RowCards>
        )}
      </DetailBlock>
    </div>
  )
}
