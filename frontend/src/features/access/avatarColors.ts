/** Warna avatar user, dipilih dari username supaya user yang sama selalu berwarna sama. */
const AVATAR_COLORS = ['#28475f', '#2f7fd6', '#4f5bd5', '#1f8a4c', '#0e8f8a', '#b7791f', '#c2410c', '#be3a6b']

export function avatarColorOf(text: string): string {
  let sum = 0
  for (const character of text) sum += character.charCodeAt(0)
  return AVATAR_COLORS[sum % AVATAR_COLORS.length]
}
