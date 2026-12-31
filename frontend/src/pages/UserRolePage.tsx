import { BackLink } from '@/components/BackLink'
import { UserRoleManager } from '@/features/access'
import { useAuthentication } from '@/features/auth'
import { backPathForSection, MENU_LOOKS } from '@/layouts/moduleGroups'

/** Halaman Settings > User Role: menu yang menyala untuk setiap user NDS (tabel approval_menus dan approval_user_menus di NDS). */
export function UserRolePage() {
  const { loggedInUser } = useAuthentication()
  const backPath = backPathForSection('/settings/user-role')

  return (
    <>
      <BackLink to={backPath} />
      <UserRoleManager signedInUserId={loggedInUser?.id} looks={MENU_LOOKS} backPath={backPath} />
    </>
  )
}
