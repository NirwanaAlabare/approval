import { Navigate, useParams } from 'react-router'

import { ModuleGroupView } from '@/layouts/ModuleGroupView'
import { findModuleGroup } from '@/layouts/moduleGroups'

/** Halaman satu grup modul (misalnya /modules/finance): kotak-kotak menu di grup itu. */
export function ModuleGroupPage() {
  const { groupId } = useParams()
  const group = findModuleGroup(groupId)

  // Grup yang tidak dikenal: kembali ke halaman Modules.
  if (!group) return <Navigate to="/" replace />
  return <ModuleGroupView key={group.id} group={group} />
}
