import { MySignature } from '@/features/signature'

/** Isi halaman My signature; kartu, tombol Back, dan menu akunnya dari AccountLayout. */
export function SignaturePage() {
  return (
    <>
      <h1 className="panel-title">My Signature</h1>
      <p className="panel-subtitle">
        Draw your signature with your finger, a pen or the mouse. It is saved for documents that need your signature.
      </p>

      <MySignature />
    </>
  )
}
