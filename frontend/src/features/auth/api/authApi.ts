import { backendApi } from '@/lib/backendApi'

import type {
  ChangePasswordFormValues,
  CurrentUserResponseFromBackend,
  LoginFormValues,
  LoginResponseFromBackend,
  LoginSession,
  UserProfile,
} from '../types'

/**
 * Login dengan akun NDS.
 * Mengembalikan sesi login (token + data singkat pengguna) yang siap disimpan.
 */
export async function logInWithUsernameAndPassword(loginForm: LoginFormValues): Promise<LoginSession> {
  const response = await backendApi.post<LoginResponseFromBackend>('/login', {
    username: loginForm.username,
    password: loginForm.password,
    remember: loginForm.rememberMe,
  })

  const loginResult = response.data

  return {
    token: loginResult.token,
    expiresAt: loginResult.expires_at,
    rememberMe: loginResult.remember,
    user: {
      id: loginResult.user.id,
      name: loginResult.user.name,
      username: loginResult.user.username,
      accessType: loginResult.user.type,
    },
  }
}

/** Mengambil data lengkap pengguna yang sedang login, termasuk role-nya. */
export async function fetchProfileOfLoggedInUser(): Promise<UserProfile> {
  const response = await backendApi.get<CurrentUserResponseFromBackend>('/me')
  const userFromBackend = response.data.data

  return {
    id: userFromBackend.id,
    name: userFromBackend.name,
    username: userFromBackend.username,
    accessType: userFromBackend.type,
    roles: (userFromBackend.roles ?? []).map((role) => ({ id: role.id, name: role.name })),
    createdAt: userFromBackend.created_at,
    updatedAt: userFromBackend.updated_at,
  }
}

/** Mengganti password akun NDS milik pengguna yang sedang login. */
export async function changePasswordOfLoggedInUser(passwordForm: ChangePasswordFormValues): Promise<void> {
  await backendApi.patch('/change-password', {
    old_password: passwordForm.currentPassword,
    password: passwordForm.newPassword,
  })
}
