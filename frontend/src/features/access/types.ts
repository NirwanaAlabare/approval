import type { ComponentType } from 'react'

// ---------------------------------------------------------------------------
// Bentuk data yang dipakai di dalam aplikasi React (camelCase, mudah dibaca).
// ---------------------------------------------------------------------------

/** Kunci menu User Role, sama dengan models.MenuUserRole di backend. */
export const MENU_USER_ROLE = 'user-role'

/** Satu menu aplikasi yang bisa dinyalakan untuk user, misalnya "Payment Voucher List" di grup Finance. */
export interface AppMenu {
  key: string
  name: string
  group: string
}

/** User NDS beserta menu yang menyala untuknya di aplikasi ini. */
export interface AccessUser {
  id: number
  name: string
  username: string
  department: string | null
  /** Level akses NDS, misalnya "admin" atau "hr". */
  accessType: string | null
  /** Kunci menu (AppMenu.key), urut seperti daftar menu. */
  menus: string[]
}

/** Satu halaman daftar user, beserta semua menu yang bisa dinyalakan dan jumlah user per menu. */
export interface AccessUserPage {
  users: AccessUser[]
  total: number
  page: number
  pageSize: number
  menus: AppMenu[]
  /** User NDS aktif yang punya minimal satu menu (tidak terpengaruh pencarian). */
  usersWithAccess: number
  /** Jumlah user aktif per menu (AppMenu.key). */
  menuUserCounts: Record<string, number>
}

/** Ikon dan warna sebuah menu atau grup, sama dengan kotaknya di halaman Modules. */
export interface MenuLook {
  icon: ComponentType<{ size?: number }>
  color: string
  tint: string
}

/** Tampilan menu (per AppMenu.key) dan grup (per AppMenu.group). Yang tidak ada memakai warna netral. */
export interface MenuLooks {
  menus: Record<string, MenuLook>
  groups: Record<string, MenuLook>
}

// ---------------------------------------------------------------------------
// Bentuk data persis seperti yang dikirim backend Go (snake_case).
// Hanya dipakai di folder api/, lalu langsung diubah ke bentuk di atas.
// ---------------------------------------------------------------------------

export interface AccessUserFromBackend {
  id: number
  name: string
  username: string
  department: string | null
  type: string | null
  menus: string[]
}

export interface AccessUserPageFromBackend {
  users: AccessUserFromBackend[]
  total: number
  page: number
  page_size: number
  menus: AppMenu[]
  users_with_access: number
  menu_user_counts: Record<string, number>
}
