import axios from 'axios'
import { useEffect, useState } from 'react'

import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { getReadableErrorMessage } from '@/lib/getReadableErrorMessage'

import { fetchMarketingImage } from '../api/marketingApprovalApi'
import type { MarketingApprovalDefinition } from '../marketingApprovals'

/**
 * Gambar Costing (untuk BOM: gambar Costing-nya), seperti kotak Image di NDS: gambar besar dengan tombol sebelum /
 * sesudah dan deretan gambar kecil. Gambar diambil lewat API karena butuh token login.
 */
export function MarketingImages({
  approval,
  documentId,
  imageCount,
}: {
  approval: MarketingApprovalDefinition
  documentId: number
  imageCount: number
}) {
  const [imageUrls, setImageUrls] = useState<(string | null)[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [shownIndex, setShownIndex] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const createdUrls: string[] = []

    Promise.all(
      Array.from({ length: imageCount }, (_, index) =>
        fetchMarketingImage(approval, documentId, index, controller.signal)
          .then((blob) => {
            const url = URL.createObjectURL(blob)
            createdUrls.push(url)
            return url
          })
          // Satu gambar yang hilang di server tidak menggagalkan gambar lain.
          .catch((error: unknown) => {
            if (axios.isCancel(error)) throw error
            return null
          }),
      ),
    )
      .then((urls) => {
        setImageUrls(urls)
        if (urls.every((url) => url === null)) setErrorMessage('The images are not available on the server.')
      })
      .catch((error: unknown) => {
        if (!axios.isCancel(error)) setErrorMessage(getReadableErrorMessage(error))
      })

    return () => {
      controller.abort()
      for (const url of createdUrls) URL.revokeObjectURL(url)
    }
  }, [approval, documentId, imageCount])

  if (errorMessage) return <p className="alert alert-error">{errorMessage}</p>
  if (imageUrls.length === 0) return <p className="muted loading-text">Loading images...</p>

  const shownUrl = imageUrls[shownIndex]

  return (
    <div className="mkt-images">
      <div className="mkt-image-stage">
        {imageCount > 1 && (
          <button
            type="button"
            className="mkt-image-nav is-previous"
            onClick={() => setShownIndex((index) => (index - 1 + imageCount) % imageCount)}
            aria-label="Previous image"
          >
            <ChevronLeftIcon size={18} />
          </button>
        )}
        {shownUrl ? (
          <img src={shownUrl} alt={`Image ${shownIndex + 1} of ${imageCount}`} />
        ) : (
          <span className="muted">Image not available</span>
        )}
        {imageCount > 1 && (
          <button
            type="button"
            className="mkt-image-nav is-next"
            onClick={() => setShownIndex((index) => (index + 1) % imageCount)}
            aria-label="Next image"
          >
            <ChevronRightIcon size={18} />
          </button>
        )}
        {shownIndex === 0 && <span className="mkt-image-cover">Cover</span>}
        <span className="mkt-image-count">
          {shownIndex + 1} / {imageCount}
        </span>
      </div>

      {imageCount > 1 && (
        <div className="mkt-image-thumbs">
          {imageUrls.map((url, index) => (
            <button
              key={index}
              type="button"
              className={index === shownIndex ? 'mkt-image-thumb is-active' : 'mkt-image-thumb'}
              onClick={() => setShownIndex(index)}
              aria-label={`Show image ${index + 1}`}
              aria-pressed={index === shownIndex}
            >
              {url ? <img src={url} alt="" /> : <span>?</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
