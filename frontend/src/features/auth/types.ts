// ---------------------------------------------------------------------------
// Bentuk data yang dipakai di dalam aplikasi React (camelCase, mudah dibaca).
// ---------------------------------------------------------------------------

/** Data singkat pengguna yang didapat saat login, disimpan bersama sesi login. */
export interface LoggedInUser {
  id: number
  name: string
  username: string
  /** Level akses dari NDS, misalnya "admin", "superadmin", "hr", "dc". Bisa kosong. */
  accessType: string | null
}

/** Data lengkap pengguna dari endpoint /me, termasuk daftar role-nya. */
export interface UserProfile extends LoggedInUser {
  roles: UserRole[]
  createdAt: string
  updatedAt: string
}

export interface UserRole {
  id: number
  name: string
}

/** Semua yang perlu diingat setelah login berhasil. */
export interface LoginSession {
  token: string
  /** Waktu token kedaluwarsa, format ISO, misalnya "2026-12-18T17:00:00+07:00". */
  expiresAt: string
  /** true = sesi bertahan walau browser ditutup ("Ingat saya"). */
  rememberMe: boolean
  user: LoggedInUser
}

/** Isi form login. */
export interface LoginFormValues {
  username: string
  password: string
  rememberMe: boolean
}

/** Isi form ganti password. */
export interface ChangePasswordFormValues {
  currentPassword: string
  newPassword: string
  newPasswordConfirmation: string
}

// ---------------------------------------------------------------------------
// Bentuk data persis seperti yang dikirim backend Go (snake_case).
// Hanya dipakai di authApi.ts, lalu langsung diubah ke bentuk di atas.
// ---------------------------------------------------------------------------

export interface LoginResponseFromBackend {
  message: string
  token: string
  remember: boolean
  expires_at: string
  user: {
    id: number
    name: string
    username: string
    type: string | null
  }
}

export interface CurrentUserResponseFromBackend {
  message: string
  data: {
    id: number
    name: string
    username: string
    email: string
    department: string | null
    type: string | null
    role_id: number | null
    created_at: string
    updated_at: string
    roles?: { id: number; name: string }[]
  }
}
