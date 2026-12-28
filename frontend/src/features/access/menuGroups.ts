import type { AppMenu } from './types'

/** Menu dikelompokkan per grup, urutan grup dan menu mengikuti daftar dari backend. */
export function groupMenus(menus: AppMenu[]): { group: string; menus: AppMenu[] }[] {
  const groups: { group: string; menus: AppMenu[] }[] = []
  for (const menu of menus) {
    const existing = groups.find((candidate) => candidate.group === menu.group)
    if (existing) existing.menus.push(menu)
    else groups.push({ group: menu.group, menus: [menu] })
  }
  return groups
}
