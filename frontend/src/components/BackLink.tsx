import { Link } from 'react-router'

import { setPageTransitionDirection } from '@/lib/pageTransition'

import { ArrowLeftIcon } from './icons'

/**
 * Tombol "Back" berbentuk pil putih dengan lingkaran panah, di atas halaman. Halaman tujuan masuk dari kiri
 * (animasi kembali seperti aplikasi Android).
 *
 *   <BackLink to="/modules/finance" />
 */
export function BackLink({ to }: { to: string }) {
  return (
    <Link to={to} className="back-link" viewTransition onClick={() => setPageTransitionDirection('back')}>
      <span>
        <ArrowLeftIcon size={16} />
      </span>
      Back
    </Link>
  )
}
