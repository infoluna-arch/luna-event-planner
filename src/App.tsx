import { useEffect, useState } from 'react'
import { api } from './api'
import type { SiteContent } from './types'
import PublicSite from './PublicSite'
import AdminApp from './AdminApp'
import GalleryPage from './GalleryPage'
import { BlogArticlePage, BlogListingPage } from './BlogPages'
import bundledContent from '../data/content.json'

// Bundled content keeps the page stable while the live CMS request resolves,
// but testimonials must only ever come from the verified CMS response.
const publicFallback = { ...bundledContent, testimonials: [] } as unknown as SiteContent

export default function App() {
  const [content, setContent] = useState<SiteContent | null>(() => window.location.pathname.startsWith('/admin') ? null : publicFallback)
  const [error, setError] = useState('')
  const isAdmin = window.location.pathname.startsWith('/admin')
  const gallerySlug = window.location.pathname.match(/^\/gallery\/([^/]+)\/?$/)?.[1]
  const blogPreviewId = window.location.pathname.match(/^\/blog\/preview\/([^/]+)\/?$/)?.[1]
  const blogSlug = window.location.pathname.match(/^\/blog\/([^/]+)\/?$/)?.[1]
  const blogIndex = /^\/blog\/?$/.test(window.location.pathname)

  useEffect(() => { if (!isAdmin) api.content().then(setContent).catch((reason) => setError(reason.message)) }, [isAdmin])
  if (isAdmin) return <AdminApp initialContent={content} onContentChange={setContent} />
  if (error && !content) return <main className="site-state"><h1>We’ll be right back.</h1><p>{error}</p><button className="button" onClick={() => window.location.reload()}>Try again</button></main>
  if (!content) return <main className="site-state" aria-live="polite"><img src="/assets/luna-logo-dark.png" alt="Luna Event Planners" /><p>Preparing your experience…</p></main>
  if (gallerySlug) return <GalleryPage content={content} slug={decodeURIComponent(gallerySlug)} />
  if (blogPreviewId) return <BlogArticlePage content={content} previewId={decodeURIComponent(blogPreviewId)} />
  if (blogSlug) return <BlogArticlePage content={content} slug={decodeURIComponent(blogSlug)} />
  if (blogIndex) return <BlogListingPage content={content} />
  return <PublicSite content={content} />
}
