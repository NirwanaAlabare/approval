import { backendApi } from '@/lib/backendApi'

import type { AccessUser, AccessUserFromBackend, AccessUserPage, AccessUserPageFromBackend } from '../types'

interface Answer<Data> {
  message: string
  data: Data
}

/** Kunci menu yang boleh dibuka pengguna yang sedang login (dinyalakan di User Role). */
export async function fetchMyMenus(): Promise<string[]> {
  const response = await backendApi.get<Answer<string[]>>('/access/my-menus')
  return response.data.data
}

/**
 * Satu halaman user NDS yang nama atau username-nya mengandung search: yang punya menu di atas, lalu urut nama.
 * onlyWithMenus = hanya user yang sudah punya menu; menu = hanya user yang punya menu itu.
 */
export async function fetchAccessUsers(options: {
  search: string
  onlyWithMenus: boolean
  menu?: string | null
  page: number
  pageSize: number
}): Promise<AccessUserPage> {
  const response = await backendApi.get<Answer<AccessUserPageFromBackend>>('/access/users', {
    params: {
      search: options.search.trim() || undefined,
      only_with_menus: options.onlyWithMenus || undefined,
      menu: options.menu || undefined,
      page: options.page,
      page_size: options.pageSize,
    },
  })
  const pageFromBackend = response.data.data
  return {
    users: pageFromBackend.users.map(toAccessUser),
    total: pageFromBackend.total,
    page: pageFromBackend.page,
    pageSize: pageFromBackend.page_size,
    menus: pageFromBackend.menus,
    usersWithAccess: pageFromBackend.users_with_access,
    menuUserCounts: pageFromBackend.menu_user_counts,
  }
}

/** Ganti semua menu seorang user (daftar kosong = tidak ada menu). Mengembalikan user dengan menu barunya. */
export async function saveUserMenus(userId: number, menus: string[]): Promise<AccessUser> {
  const response = await backendApi.put<Answer<AccessUserFromBackend>>(`/access/users/${userId}/menus`, { menus })
  return toAccessUser(response.data.data)
}

function toAccessUser(fromBackend: AccessUserFromBackend): AccessUser {
  return {
    id: fromBackend.id,
    name: fromBackend.name,
    username: fromBackend.username,
    department: fromBackend.department,
    accessType: fromBackend.type,
    menus: fromBackend.menus,
  }
}
