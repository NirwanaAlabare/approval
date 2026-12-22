import { useAuthentication, useProfileOfLoggedInUser } from '@/features/auth'

export function DashboardPage() {
  const { loggedInUser, isAdmin } = useAuthentication()
  const { userProfile, isLoading, errorMessage } = useProfileOfLoggedInUser()

  const firstLetterOfName = loggedInUser?.name.charAt(0).toUpperCase() ?? '?'

  return (
    <>
      <section className="panel">
        <div className="greeting">
          <span className="avatar">{firstLetterOfName}</span>
          <div>
            <h1 className="panel-title">Halo, {loggedInUser?.name}</h1>
            <p className="muted">
              Selamat datang di Nirwana Digital Solution. {isAdmin && <span className="pill pill-blue">Admin</span>}
            </p>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2 className="section-title">Profil kamu</h2>

        {isLoading && <p className="muted">Sedang memuat profil...</p>}

        {errorMessage && <p className="alert alert-error">{errorMessage}</p>}

        {userProfile && (
          <dl className="detail-grid">
            <div>
              <dt>Username</dt>
              <dd>{userProfile.username}</dd>
            </div>
            <div>
              <dt>Level akses</dt>
              <dd>{userProfile.accessType ?? '-'}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>
                {userProfile.roles.length === 0
                  ? '-'
                  : userProfile.roles.map((role) => role.name).join(', ')}
              </dd>
            </div>
          </dl>
        )}
      </section>
    </>
  )
}
