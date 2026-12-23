/** Ambil huruf depan dari dua kata pertama nama, misalnya "Sifa Maryam" menjadi "SM". */
export function getInitialsOfName(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
}
