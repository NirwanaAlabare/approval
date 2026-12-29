import { MySignature } from '@/features/signature'

/** Isi halaman Digital signature; kartu, tombol Back, dan menu akunnya dari AccountLayout. */
export function SignaturePage() {
  return (
    <>
      <h1 className="panel-title">Digital Signature</h1>
      <p className="panel-subtitle">
        Draw your signature with your finger, a pen or the mouse. It is saved for documents that need your signature.
      </p>

      <MySignature />
    </>
  )
}
