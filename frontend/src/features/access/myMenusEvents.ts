const MY_MENUS_CHANGED_EVENT = 'my-menus-changed'

/** Dipanggil setelah menu user berubah, supaya menu samping dan halaman modul memuat ulang menu pengguna. */
export function notifyMyMenusChanged() {
  window.dispatchEvent(new Event(MY_MENUS_CHANGED_EVENT))
}

/** Mengembalikan fungsi untuk berhenti mendengarkan (cocok sebagai cleanup useEffect). */
export function listenToMyMenusChanges(listener: () => void): () => void {
  window.addEventListener(MY_MENUS_CHANGED_EVENT, listener)
  return () => window.removeEventListener(MY_MENUS_CHANGED_EVENT, listener)
}
