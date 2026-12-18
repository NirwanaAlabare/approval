import { Link } from 'react-router'

export function PageNotFound() {
  return (
    <div className="center-page">
      <div className="panel">
        <h1 className="panel-title">Halaman tidak ditemukan</h1>
        <p className="panel-subtitle">Alamat yang kamu buka tidak ada.</p>
        <Link to="/" className="button button-primary">
          Kembali ke beranda
        </Link>
      </div>
    </div>
  )
}
