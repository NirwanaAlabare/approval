import type { CSSProperties } from 'react'

import { FileTextIcon } from '@/components/icons'

import type { MenuLook, MenuLooks } from './types'

/** Warna netral untuk menu atau grup yang belum punya tampilan sendiri. */
const PLAIN_LOOK: MenuLook = { icon: FileTextIcon, color: '#36506a', tint: '#eef3f9' }

export function lookOfMenu(looks: MenuLooks | undefined, menuKey: string): MenuLook {
  return looks?.menus[menuKey] ?? PLAIN_LOOK
}

export function lookOfGroup(looks: MenuLooks | undefined, group: string): MenuLook {
  return looks?.groups[group] ?? PLAIN_LOOK
}

/** Warna menu atau grup sebagai variabel CSS (--menu-color, --menu-tint), untuk style={...}. */
export function lookStyle(look: MenuLook): CSSProperties {
  return { '--menu-color': look.color, '--menu-tint': look.tint } as CSSProperties
}
