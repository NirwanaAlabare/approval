// "Pintu depan" fitur pengaturan akses (menu di tabel approval_menus, menu per user di approval_user_menus, keduanya di NDS).
// Bagian lain aplikasi cukup import dari '@/features/access'.

export { UserRoleManager } from './components/UserRoleManager'
export { useMyMenus } from './hooks/useMyMenus'
export { MENU_USER_ROLE } from './types'
export type { AccessUser, AppMenu, MenuLook, MenuLooks } from './types'
