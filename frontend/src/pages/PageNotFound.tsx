import { Link } from 'react-router'

export function PageNotFound() {
  return (
    <div className="center-page">
      <div className="panel">
        <h1 className="panel-title">Page not found</h1>
        <p className="panel-subtitle">The address you opened does not exist.</p>
        <Link to="/" className="button button-primary">
          Back to dashboard
        </Link>
      </div>
    </div>
  )
}
