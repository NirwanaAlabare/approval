// Kabar "antrean approval berubah" (setelah approve/cancel), supaya badge di navbar ikut diperbarui
// tanpa harus pindah halaman. Memakai event di window, jadi pengirim dan pendengar tidak perlu saling kenal.

const APPROVAL_QUEUE_CHANGED_EVENT = 'approval-queue-changed'

export function notifyApprovalQueueChanged() {
  window.dispatchEvent(new Event(APPROVAL_QUEUE_CHANGED_EVENT))
}

/** Mengembalikan fungsi untuk berhenti mendengarkan (cocok sebagai cleanup useEffect). */
export function listenToApprovalQueueChanges(listener: () => void): () => void {
  window.addEventListener(APPROVAL_QUEUE_CHANGED_EVENT, listener)
  return () => window.removeEventListener(APPROVAL_QUEUE_CHANGED_EVENT, listener)
}
