// Angka di halaman Costing / BOM: jumlah desimal sama dengan NDS, format angka sama dengan aplikasi ini (1,234.56).

const formatters = new Map<string, Intl.NumberFormat>()

/** Angka dengan paling sedikit minDecimals dan paling banyak maxDecimals desimal. Kosong = "-". */
function formatNumber(value: number | null | undefined, minDecimals: number, maxDecimals: number): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '-'
  const key = `${minDecimals}-${maxDecimals}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: minDecimals,
      maximumFractionDigits: maxDecimals,
    })
    formatters.set(key, formatter)
  }
  return formatter.format(value)
}

/** Desimal tetap, seperti number_format NDS: formatFixed(1234.5, 2) = "1,234.50". */
export function formatFixed(value: number | null | undefined, decimals: number): string {
  return formatNumber(value, decimals, decimals)
}

/** Sampai maxDecimals desimal tanpa nol di belakang, seperti NDS (rtrim nol): formatTrimmed(1.5, 4) = "1.5". */
export function formatTrimmed(value: number | null | undefined, maxDecimals: number): string {
  return formatNumber(value, 0, maxDecimals)
}

/** Angka di daftar (qty), seperti NDS: sampai 4 desimal, tanpa nol di belakang. */
export function formatMarketingNumber(value: number | null | undefined): string {
  return formatTrimmed(value, 4)
}

/** CM Price seperti NDS: 4 desimal, nol di belakang dibuang sampai tersisa 2 desimal ("1.23", "1.2345"). */
export function formatCmPrice(value: number | null | undefined): string {
  return formatNumber(value ?? 0, 2, 4)
}

/** Confirm price seperti di NDS: USD 4 desimal, mata uang lain 2 desimal. */
export function formatPrice(value: number | null | undefined, currency: string | null): string {
  return formatFixed(value, currency?.toUpperCase() === 'USD' ? 4 : 2)
}

// ---------------------------------------------------------------------------
// Title Case seperti NDS (public/dist/js/marketing/title-case.js), dipakai di tempat yang sama dengan halaman detail
// Costing NDS (class mkt-tc): hanya tampilan, data tidak diubah.
// ---------------------------------------------------------------------------

/** Singkatan badan usaha, negara, dokumen, musim dan angka romawi yang tetap kapital. */
const KEEP_UPPER = new Set([
  ...['PT', 'CV', 'UD', 'TBK', 'PD', 'LTD', 'CO', 'INC', 'LLC', 'LLP', 'PLC', 'CORP', 'PTE', 'SDN', 'BHD', 'GMBH'],
  ...['AG', 'SA', 'SRL', 'SPA', 'BV', 'NV', 'KK', 'JSC', 'JV'],
  ...['USA', 'US', 'UK', 'UAE', 'EU', 'HK', 'PRC', 'RRC', 'RI', 'KSA'],
  ...['PO', 'SO', 'WS', 'BOM', 'JO', 'QC', 'QA', 'FOB', 'CMT', 'CIF', 'EXW', 'DDP', 'IDR', 'USD', 'SMV'],
  ...['FW', 'SS', 'AW', 'SP', 'HO'],
  ...['II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII'],
])

function isKeptUpper(part: string): boolean {
  const core = part.replace(/[^A-Za-z]/g, '').toUpperCase()
  if (core === '') return false
  // Daftar singkatan, atau kode 2-5 huruf tanpa vokal (NPD, SHP, PCS, KGM, YDS).
  return KEEP_UPPER.has(core) || /^[BCDFGHJKLMNPQRSTVWXZ]{2,5}$/.test(core)
}

function casePart(part: string): string {
  if (part === '' || /\d/.test(part)) return part
  if (isKeptUpper(part)) return part.toUpperCase()
  const lower = part.toLowerCase()
  const index = lower.search(/[a-z]/)
  return index === -1 ? lower : lower.slice(0, index) + lower.charAt(index).toUpperCase() + lower.slice(index + 1)
}

function caseWord(word: string): string {
  if (/\d/.test(word)) return word
  // Dipisah di - / ( ) & . , supaya "T-SHIRT" menjadi "T-Shirt"; apostrof tidak (MEN'S menjadi Men's).
  return word
    .split(/([-/()&.,])/)
    .map((part, index) => (index % 2 === 1 ? part : casePart(part)))
    .join('')
}

/** "KANMAX ENTERPRISES LTD" menjadi "Kanmax Enterprises LTD", "PT.EIGERINDO" menjadi "PT. Eigerindo". */
export function toTitleCase(text: string): string {
  if (text.trim() === '') return text
  return text
    .replace(/\b(PT|CV|UD|PD)\.(?=[A-Za-z])/gi, '$1. ')
    .split(/(\s+)/)
    .map((token, index) => (index % 2 === 1 ? token : caseWord(token)))
    .join('')
}
