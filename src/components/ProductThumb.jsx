import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Package, X } from 'lucide-react'
import { cn } from '@/lib/utils'

// A small AH product photo (the product cache's image_url, only https://static.ah.nl/…),
// or a plain placeholder when there is none or it fails to load. Loaded lazily and
// without a referrer, so AH's image server isn't told which page of the app asked.
// enlargeable: tapping the photo shows it large (label: the product's name, for the
// enlarged view and the button's label). The cached photo is AH's ~200 px version.
export default function ProductThumb({ src, className, enlargeable = false, label = '' }) {
  const [failed, setFailed] = useState(false)
  const [big, setBig] = useState(false)
  const box = cn('flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white', className)

  if (!src || failed) {
    return (
      <span className={cn(box, 'bg-muted text-muted-foreground')} aria-hidden="true">
        <Package className="h-4 w-4" />
      </span>
    )
  }
  const img = (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="h-full w-full object-contain"
      onError={() => setFailed(true)}
    />
  )
  if (!enlargeable) return <span className={box}>{img}</span>
  return (
    <>
      <button
        type="button"
        onClick={() => setBig(true)}
        aria-label={label ? `Show a larger photo of ${label}` : 'Show a larger photo'}
        className={cn(box, 'cursor-zoom-in ring-offset-background transition-shadow hover:ring-2 hover:ring-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary')}
      >
        {img}
      </button>
      {big && <Enlarged src={src} label={label} onClose={() => setBig(false)} />}
    </>
  )
}

function Enlarged({ src, label, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label || 'Product photo'}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <figure onClick={(e) => e.stopPropagation()} className="relative flex max-w-[90vw] flex-col items-center gap-3 rounded-[18px] bg-white p-5 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          autoFocus
          aria-label="Close"
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-100"
        >
          <X className="h-5 w-5" />
        </button>
        <img
          src={src}
          alt={label}
          referrerPolicy="no-referrer"
          className="h-[min(70vh,320px)] w-[min(80vw,320px)] object-contain"
        />
        {label && <figcaption className="max-w-[320px] text-center text-sm font-medium text-neutral-900">{label}</figcaption>}
      </figure>
    </div>,
    document.body
  )
}
