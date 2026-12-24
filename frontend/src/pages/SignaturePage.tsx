import { BackLink } from '@/components/BackLink'
import { MySignature } from '@/features/signature'

export function SignaturePage() {
  return (
    <>
      <BackLink to="/" />

      <section className="panel narrow-panel">
        <h1 className="panel-title">My Signature</h1>
        <p className="panel-subtitle">
          Draw your signature with your finger, a pen or the mouse. It is saved for documents that need your
          signature.
        </p>

        <MySignature />
      </section>
    </>
  )
}
