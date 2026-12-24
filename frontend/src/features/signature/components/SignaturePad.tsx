import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

type Point = { x: number; y: number }
type Stroke = Point[]

const INK_COLOR = '#1b2b4b'
/** Tebal garis dalam piksel layar. */
const INK_WIDTH = 2.6
/** Gambar yang disimpan dibuat 2x lebih tajam dari ukurannya di layar, supaya tetap jelas saat dicetak. */
const EXPORT_SCALE = 2
/** Jarak kosong di sekeliling TTD pada gambar yang disimpan. */
const EXPORT_PADDING = 8

type SignaturePadProps = {
  isSaving: boolean
  /** imageDataUrl: PNG transparan, dipotong pas di sekeliling coretan. */
  onSave: (imageDataUrl: string) => void
  /** Kalau ada, muncul tombol Cancel (dipakai saat mengganti TTD yang sudah ada). */
  onCancel?: () => void
}

/**
 * Kotak untuk menggambar TTD dengan jari (HP/tablet), pena, atau mouse.
 * Coretan disimpan sebagai titik-titik, jadi bisa digambar ulang dengan rapi saat ukuran kotak berubah.
 */
export function SignaturePad({ isSaving, onSave, onCancel }: SignaturePadProps) {
  const canvasElement = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Stroke[]>([])
  const drawingPointerId = useRef<number | null>(null)
  const [hasDrawing, setHasDrawing] = useState(false)

  // Ukuran canvas mengikuti ukuran kotak dan ketajaman layar; setiap kali berubah, coretan digambar ulang.
  useEffect(() => {
    const canvas = canvasElement.current
    if (!canvas) return

    const resizeObserver = new ResizeObserver(() => {
      const pixelRatio = window.devicePixelRatio || 1
      canvas.width = Math.round(canvas.clientWidth * pixelRatio)
      canvas.height = Math.round(canvas.clientHeight * pixelRatio)
      redrawCanvas(canvas, strokes.current)
    })
    resizeObserver.observe(canvas)
    return () => resizeObserver.disconnect()
  }, [])

  function pointOf(event: PointerEvent, canvas: HTMLCanvasElement): Point {
    const box = canvas.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  function startStroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (isSaving || drawingPointerId.current !== null) return
    if (event.pointerType === 'mouse' && event.button !== 0) return

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingPointerId.current = event.pointerId
    strokes.current.push([pointOf(event.nativeEvent, event.currentTarget)])
    redrawCanvas(event.currentTarget, strokes.current)
    setHasDrawing(true)
  }

  function continueStroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.pointerId !== drawingPointerId.current) return

    // Gerakan cepat dikirim browser sebagai beberapa titik sekaligus; semuanya dipakai supaya garis halus.
    const nativeEvent = event.nativeEvent
    const coalescedEvents = typeof nativeEvent.getCoalescedEvents === 'function' ? nativeEvent.getCoalescedEvents() : []
    const movedEvents = coalescedEvents.length > 0 ? coalescedEvents : [nativeEvent]

    const currentStroke = strokes.current[strokes.current.length - 1]
    for (const movedEvent of movedEvents) {
      currentStroke.push(pointOf(movedEvent, event.currentTarget))
    }
    redrawCanvas(event.currentTarget, strokes.current)
  }

  function endStroke(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.pointerId === drawingPointerId.current) drawingPointerId.current = null
  }

  function clearDrawing() {
    strokes.current = []
    if (canvasElement.current) redrawCanvas(canvasElement.current, [])
    setHasDrawing(false)
  }

  return (
    <div className="signature-pad">
      <div className={hasDrawing ? 'signature-pad-paper has-drawing' : 'signature-pad-paper'}>
        <span className="signature-pad-hint" aria-hidden="true">
          Sign here
        </span>
        <span className="signature-pad-line" aria-hidden="true" />
        <canvas
          ref={canvasElement}
          className="signature-pad-canvas"
          aria-label="Signature drawing area: draw with your finger, pen or mouse"
          onPointerDown={startStroke}
          onPointerMove={continueStroke}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
        />
      </div>

      <div className="signature-pad-actions">
        {onCancel && (
          <button type="button" className="button" onClick={onCancel} disabled={isSaving}>
            Cancel
          </button>
        )}
        <button type="button" className="button" onClick={clearDrawing} disabled={!hasDrawing || isSaving}>
          Clear
        </button>
        <button
          type="button"
          className="button button-primary"
          onClick={() => onSave(exportSignature(strokes.current))}
          disabled={!hasDrawing || isSaving}
        >
          {isSaving ? 'Saving...' : 'Save signature'}
        </button>
      </div>
    </div>
  )
}

function redrawCanvas(canvas: HTMLCanvasElement, strokesToDraw: Stroke[]) {
  const context = canvas.getContext('2d')
  if (!context) return

  const pixelRatio = canvas.clientWidth > 0 ? canvas.width / canvas.clientWidth : 1
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  drawStrokes(context, strokesToDraw)
}

/** Garis dibuat melengkung halus melewati titik tengah antar titik (kurva kuadratik). */
function drawStrokes(context: CanvasRenderingContext2D, strokesToDraw: Stroke[]) {
  context.strokeStyle = INK_COLOR
  context.lineWidth = INK_WIDTH
  context.lineCap = 'round'
  context.lineJoin = 'round'

  for (const stroke of strokesToDraw) {
    const [firstPoint] = stroke
    context.beginPath()
    context.moveTo(firstPoint.x, firstPoint.y)

    if (stroke.length === 1) {
      // Satu ketukan tetap terlihat sebagai titik.
      context.lineTo(firstPoint.x + 0.01, firstPoint.y)
    } else {
      for (let index = 1; index < stroke.length - 1; index++) {
        const point = stroke[index]
        const nextPoint = stroke[index + 1]
        context.quadraticCurveTo(point.x, point.y, (point.x + nextPoint.x) / 2, (point.y + nextPoint.y) / 2)
      }
      const lastPoint = stroke[stroke.length - 1]
      context.lineTo(lastPoint.x, lastPoint.y)
    }
    context.stroke()
  }
}

/** PNG transparan yang dipotong pas di sekeliling coretan, supaya mudah ditempel di dokumen nanti. */
function exportSignature(strokesToExport: Stroke[]): string {
  const points = strokesToExport.flat()
  const edge = EXPORT_PADDING + INK_WIDTH
  const left = Math.min(...points.map((point) => point.x)) - edge
  const top = Math.min(...points.map((point) => point.y)) - edge
  const right = Math.max(...points.map((point) => point.x)) + edge
  const bottom = Math.max(...points.map((point) => point.y)) + edge

  const exportCanvas = document.createElement('canvas')
  exportCanvas.width = Math.ceil((right - left) * EXPORT_SCALE)
  exportCanvas.height = Math.ceil((bottom - top) * EXPORT_SCALE)
  const context = exportCanvas.getContext('2d')
  if (!context) throw new Error('This browser cannot save drawings.')

  context.setTransform(EXPORT_SCALE, 0, 0, EXPORT_SCALE, -left * EXPORT_SCALE, -top * EXPORT_SCALE)
  drawStrokes(context, strokesToExport)
  return exportCanvas.toDataURL('image/png')
}
