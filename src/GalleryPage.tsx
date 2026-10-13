import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Menu, X } from 'lucide-react'
import type { SiteContent } from './types'

export default function GalleryPage({ content, slug }: { content: SiteContent; slug: string }) {
  const category = content.gallery.find((item) => item.slug === slug && item.visible)
  const photos = (category?.images || []).filter((item) => item.visible)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (lightbox === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null)
      if (event.key === 'ArrowLeft') setLightbox((lightbox - 1 + photos.length) % photos.length)
      if (event.key === 'ArrowRight') setLightbox((lightbox + 1) % photos.length)
    }
    document.body.classList.add('modal-open')
    document.addEventListener('keydown', onKey)
    closeButton.current?.focus()
    return () => { document.body.classList.remove('modal-open'); document.removeEventListener('keydown', onKey) }
  }, [lightbox, photos.length])

  if (!category) return <main className="gallery-not-found"><img src={content.branding.logoDark} alt="Luna Event Planners" /><h1>Gallery not found</h1><p>This event gallery is not available.</p><a className="button" href="/"><ArrowLeft />Return home</a></main>

  return <div className="gallery-page" style={{ '--luna': content.branding.primary, '--luna-deep': content.branding.deepGreen, '--ink': content.branding.ink, '--white': content.branding.white, '--soft': content.branding.soft, '--serif': `'${content.branding.headingFont}', Georgia, serif`, '--sans': `'${content.branding.bodyFont}', Arial, sans-serif` } as React.CSSProperties}>
    <header className="gallery-page-header"><a href="/" aria-label="Luna Event Planners home"><img src={content.branding.logoWhite} alt="Luna Event Planners" /></a><a href="/#gallery"><ArrowLeft />Back to our work</a><Menu aria-hidden="true" /></header>
    <main>
      <div className="gallery-page-title"><p>Moments we have created</p><h1>{category.title}</h1><span>{photos.length} {photos.length === 1 ? 'photograph' : 'photographs'}</span></div>
      {photos.length ? <div className="masonry-gallery">{photos.map((photo, index) => <button key={photo.id} onClick={() => setLightbox(index)} aria-label={`Open ${category.title} photograph ${index + 1}`}><img src={photo.url} alt={`${category.title} event photograph ${index + 1}`} loading={index < 4 ? 'eager' : 'lazy'} /></button>)}</div> : <div className="gallery-empty"><h2>New photographs are coming soon.</h2><a href="/#gallery">Explore other event galleries</a></div>}
    </main>
    {lightbox !== null && photos[lightbox] && <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${category.title} image viewer`} onMouseDown={(event) => event.target === event.currentTarget && setLightbox(null)}><button ref={closeButton} className="lightbox-close" onClick={() => setLightbox(null)} aria-label="Close image viewer"><X /></button>{photos.length > 1 && <button className="lightbox-previous" onClick={() => setLightbox((lightbox - 1 + photos.length) % photos.length)} aria-label="Previous photograph"><ArrowLeft /></button>}<img src={photos[lightbox].url} alt={`${category.title} event photograph ${lightbox + 1}`} />{photos.length > 1 && <button className="lightbox-next" onClick={() => setLightbox((lightbox + 1) % photos.length)} aria-label="Next photograph"><ArrowRight /></button>}</div>}
  </div>
}
