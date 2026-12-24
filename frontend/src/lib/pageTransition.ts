/**
 * Arah animasi pindah halaman seperti aplikasi Android (lihat ::view-transition di index.css):
 * - 'forward': membuka menu, halaman baru masuk dari kanan;
 * - 'back': tombol Back atau tombol kembali browser/HP, halaman sebelumnya masuk dari kiri.
 * Disimpan sebagai atribut data-page-transition di <html>, dipasang sebelum pindah halaman.
 * Animasinya hanya jalan untuk link ber-`viewTransition` (dan tombol kembali setelahnya), di browser yang
 * mendukung View Transitions; di browser lain halaman langsung berganti seperti biasa.
 */
export type PageTransitionDirection = 'forward' | 'back'

export function setPageTransitionDirection(direction: PageTransitionDirection) {
  document.documentElement.dataset.pageTransition = direction
}

/** Tombol kembali browser/HP memakai animasi arah kembali. Mengembalikan fungsi untuk berhenti mendengarkan. */
export function listenToBrowserBack(): () => void {
  const markAsBack = () => setPageTransitionDirection('back')
  window.addEventListener('popstate', markAsBack)
  return () => window.removeEventListener('popstate', markAsBack)
}
