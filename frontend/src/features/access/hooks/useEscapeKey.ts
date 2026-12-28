import { useEffect } from 'react'

/** Menjalankan onEscape saat tombol Escape ditekan, kecuali selama isBusy (misalnya sedang menyimpan). */
export function useEscapeKey(onEscape: () => void, isBusy = false) {
  useEffect(() => {
    function closeWhenEscapeIsPressed(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isBusy) onEscape()
    }

    document.addEventListener('keydown', closeWhenEscapeIsPressed)
    return () => document.removeEventListener('keydown', closeWhenEscapeIsPressed)
  }, [isBusy, onEscape])
}
