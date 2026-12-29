import type { ReactNode } from 'react'

// Potongan tampilan yang dipakai tab Cost sheet, Materials dan Order breakdown: di PC / tablet tabel dengan kolom yang
// digabung (angka utama tebal, keterangan kecil di bawahnya), di HP satu kartu per baris. Tidak perlu digeser ke samping.

/** Teks kecil yang boleh kosong: null / false / '' dilewati. */
type Detail = ReactNode | null | false | undefined

function visibleDetails(details: Detail[]): ReactNode[] {
  return details.filter((detail) => detail !== null && detail !== false && detail !== undefined && detail !== '')
}

/** Blok berjudul untuk satu kategori / bagian, dengan jumlah baris dan total di kanan judul. */
export function DetailBlock({
  title,
  count,
  aside,
  isPlain = false,
  children,
}: {
  title: string
  count?: number
  aside?: ReactNode
  /** true = isinya kartu atau baris kosong, tidak dibungkus kartu tabel putih. */
  isPlain?: boolean
  children: ReactNode
}) {
  return (
    <section className="mkt-detail-block">
      <header className="mkt-detail-block-head">
        <h3>{title}</h3>
        {count !== undefined && <span className="count-pill">{count}</span>}
        {aside && <span className="mkt-detail-block-aside">{aside}</span>}
      </header>
      {isPlain ? children : <div className="table-wrapper is-card mkt-detail-block-body">{children}</div>}
    </section>
  )
}

/** Isi sel / isian kartu: angka utama tebal, keterangan kecil di bawahnya. */
export function Stack({ main, details = [] }: { main: ReactNode; details?: Detail[] }) {
  return (
    <>
      <b className="mkt-stack-main">{main}</b>
      {visibleDetails(details).map((detail, index) => (
        <small key={index} className="mkt-stack-detail">
          {detail}
        </small>
      ))}
    </>
  )
}

/** Nama bahan / biaya, dengan set (chip) dan keterangan kecil di bawahnya. */
export function MaterialName({ name, chip, details = [] }: { name: string; chip?: string | null; details?: Detail[] }) {
  const shownDetails = visibleDetails(details)
  return (
    <>
      <span className="mkt-material-name">{name}</span>
      {(chip || shownDetails.length > 0) && (
        <span className="mkt-material-meta">
          {chip && <span className="mkt-set-chip">{chip}</span>}
          {shownDetails.map((detail, index) => (
            <span key={index}>{detail}</span>
          ))}
        </span>
      )}
    </>
  )
}

/** Keterangan berlabel, misalnya "Supplier PT ABC": label abu-abu, isinya lebih gelap. */
export function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      {label} <em>{children}</em>
    </>
  )
}

/** Satu baris detail di HP: nomor dan nama di atas, isian di bawahnya. */
export function RowCard({ no, title, children }: { no: ReactNode; title: ReactNode; children: ReactNode }) {
  return (
    <article className="mkt-row-card">
      <header className="mkt-row-card-head">
        <span className="mkt-row-no">{no}</span>
        <div>{title}</div>
      </header>
      {children}
    </article>
  )
}

/** Isian kartu dalam dua kolom. */
export function CardValues({ children }: { children: ReactNode }) {
  return <dl className="mkt-card-values">{children}</dl>
}

export function CardValue({ label, main, details }: { label: string; main: ReactNode; details?: Detail[] }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <Stack main={main} details={details} />
      </dd>
    </div>
  )
}

/** Daftar kartu satu blok. */
export function RowCards({ children }: { children: ReactNode }) {
  return <div className="mkt-row-cards">{children}</div>
}

/** Baris total di bawah kartu (HP). */
export function TotalCard({ label, main, details }: { label: string; main: ReactNode; details?: ReactNode }) {
  return (
    <div className="mkt-total-card">
      <span>{label}</span>
      <div>
        <b>{main}</b>
        {details && <small>{details}</small>}
      </div>
    </div>
  )
}

/** Kategori tanpa baris: satu baris pendek, bukan tabel kosong. */
export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="mkt-detail-empty-line">{children}</p>
}
