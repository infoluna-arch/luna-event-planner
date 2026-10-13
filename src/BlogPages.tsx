import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Menu, X } from 'lucide-react'
import { api } from './api'
import type { BlogPost, SiteContent } from './types'
import { Footer, Logo } from './PublicSite'

const formatDate = (value: string) => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : ''
const safeUrl = (value: string) => {
  if (value.startsWith('/') || value.startsWith('#')) return value
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '' } catch { return '' }
}
const pageCanonical = (post: BlogPost, origin: string) => {
  if (!post.canonicalUrl) return `${origin}/blog/${post.slug}`
  try {
    const url = new URL(post.canonicalUrl)
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? `${origin}/blog/${post.slug}` : url.toString()
  } catch { return `${origin}/blog/${post.slug}` }
}

function usePageSeo(title: string, description: string, canonical: string, image = '', jsonLd?: object[]) {
  useEffect(() => {
    document.title = title
    const setMeta = (selector: string, attribute: string, value: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector)
      if (!element) { element = document.createElement('meta'); document.head.append(element) }
      if (selector.includes('property=')) element.setAttribute('property', selector.match(/property="([^"]+)/)?.[1] || '')
      else element.setAttribute('name', selector.match(/name="([^"]+)/)?.[1] || '')
      element.setAttribute(attribute, value)
    }
    setMeta('meta[name="description"]', 'content', description)
    setMeta('meta[property="og:title"]', 'content', title)
    setMeta('meta[property="og:description"]', 'content', description)
    if (image) setMeta('meta[property="og:image"]', 'content', new URL(image, window.location.origin).toString())
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.append(link) }
    link.href = canonical
    document.querySelectorAll('script[data-blog-jsonld]').forEach((element) => element.remove())
    for (const data of jsonLd || []) {
      const script = document.createElement('script'); script.type = 'application/ld+json'; script.dataset.blogJsonld = 'true'; script.textContent = JSON.stringify(data).replace(/</g, '\\u003c'); document.head.append(script)
    }
  }, [canonical, description, image, jsonLd, title])
}

function BlogShell({ content, children }: { content: SiteContent; children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const theme = content.activeTheme || content.themes.find((item) => item.id === 'evergreen')
  const style = { '--luna': theme?.primary || content.branding.primary, '--luna-deep': theme?.deep || content.branding.deepGreen, '--theme-accent': theme?.accent || content.branding.primary, '--ink': theme?.ink || content.branding.ink, '--white': content.branding.white, '--soft': theme?.background || content.branding.soft, '--serif': `'${content.branding.headingFont}', Georgia, serif`, '--sans': `'${content.branding.bodyFont}', Arial, sans-serif`, '--script': `'${content.branding.scriptFont}', cursive` } as React.CSSProperties
  return <div className="themed-site blog-site" style={style}>
    <header className="site-header is-scrolled blog-header"><a href="/" className="brand" aria-label="Luna Event Planners home"><Logo src={content.branding.logoWhite} /></a><nav className="desktop-nav" aria-label="Primary navigation">{content.navigation.items.filter((item) => item.visible).map((item) => <a key={item.id} className={item.destination === '/blog' ? 'active' : ''} href={item.destination.startsWith('#') ? `/${item.destination}` : item.destination}>{item.label}</a>)}</nav><a className="button button-small desktop-cta" href="/#contact">Plan Your Event<ArrowRight size={16} /></a><button className="menu-button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button><nav className={`mobile-nav ${menuOpen ? 'open' : ''}`} aria-label="Mobile navigation">{content.navigation.items.filter((item) => item.visible).map((item) => <a key={item.id} href={item.destination.startsWith('#') ? `/${item.destination}` : item.destination}>{item.label}<ArrowRight size={17} /></a>)}</nav></header>
    <main>{children}</main>
    <Footer content={content} onEnquire={() => window.location.assign('/#contact')} />
  </div>
}

function inlineNodes(text: string, keyPrefix: string): React.ReactNode[] {
  const pattern = /(!?\[[^\]]*\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g
  return text.split(pattern).filter(Boolean).map((part, index) => {
    const image = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (image) { const src = safeUrl(image[2]); return src ? <img className="blog-inline-image" key={`${keyPrefix}-${index}`} src={src} alt={image[1]} loading="lazy" /> : image[1] }
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (link) { const href = safeUrl(link[2]); return href ? <a key={`${keyPrefix}-${index}`} href={href} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{link[1]}</a> : link[1] }
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*')) return <em key={`${keyPrefix}-${index}`}>{part.slice(1, -1)}</em>
    return part
  })
}

function BlogContent({ value }: { value: string }) {
  const lines = value.split(/\r?\n/)
  const blocks: React.ReactNode[] = []
  for (let index = 0; index < lines.length;) {
    const line = lines[index].trim()
    if (!line) { index += 1; continue }
    const heading = line.match(/^(#{2,4})\s+(.+)$/)
    if (heading) { const level = heading[1].length; const children = inlineNodes(heading[2], `h-${index}`); blocks.push(level === 2 ? <h2 key={index}>{children}</h2> : level === 3 ? <h3 key={index}>{children}</h3> : <h4 key={index}>{children}</h4>); index += 1; continue }
    if (/^[-*]\s+/.test(line)) { const items = []; while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) { items.push(<li key={index}>{inlineNodes(lines[index].trim().replace(/^[-*]\s+/, ''), `ul-${index}`)}</li>); index += 1 } blocks.push(<ul key={`ul-${index}`}>{items}</ul>); continue }
    if (/^\d+\.\s+/.test(line)) { const items = []; while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) { items.push(<li key={index}>{inlineNodes(lines[index].trim().replace(/^\d+\.\s+/, ''), `ol-${index}`)}</li>); index += 1 } blocks.push(<ol key={`ol-${index}`}>{items}</ol>); continue }
    blocks.push(<p key={index}>{inlineNodes(line, `p-${index}`)}</p>); index += 1
  }
  return <div className="blog-prose">{blocks}</div>
}

export function BlogListingPage({ content }: { content: SiteContent }) {
  const [items, setItems] = useState<BlogPost[]>([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  usePageSeo('Event Planning Journal | Luna Event Planners', 'Ideas, planning guidance and celebration inspiration from Luna Event Planners.', `${window.location.origin}/blog`)
  useEffect(() => { setLoading(true); api.blogs(page).then((result) => { setItems(result.items); setPages(result.pages); setError('') }).catch((reason) => setError(reason.message)).finally(() => setLoading(false)) }, [page])
  return <BlogShell content={content}><section className="blog-index-hero"><div className="container"><a href="/">Luna Event Planners</a><h1>Ideas for celebrations that feel like you.</h1><p>Planning guidance, thoughtful details and inspiration from the Luna team.</p></div></section><section className="blog-index container">{loading ? <p className="blog-state">Loading the journal…</p> : error ? <p className="blog-state">{error}</p> : items.length ? <div className="blog-card-grid">{items.map((post) => <article className="blog-card" key={post.id}><a href={`/blog/${post.slug}`}><img src={post.featuredImage} width={post.featuredImageWidth || undefined} height={post.featuredImageHeight || undefined} alt={post.imageAlt} loading="lazy" /><div><p>{post.category || 'Luna Journal'} · {formatDate(post.publishedAt)}</p><h2>{post.title}</h2><span>{post.excerpt}</span><strong>Read article <ArrowRight /></strong></div></a></article>)}</div> : <div className="blog-empty"><h2>The journal is being prepared.</h2><p>Published planning stories will appear here.</p></div>}{pages > 1 && <nav className="blog-pagination" aria-label="Blog pages"><button disabled={page === 1} onClick={() => setPage((current) => current - 1)}><ArrowLeft />Previous</button><span>Page {page} of {pages}</span><button disabled={page === pages} onClick={() => setPage((current) => current + 1)}>Next<ArrowRight /></button></nav>}</section></BlogShell>
}

export function BlogArticlePage({ content, slug, previewId = '' }: { content: SiteContent; slug?: string; previewId?: string }) {
  const [post, setPost] = useState<BlogPost | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const request = previewId ? api.adminBlog(previewId) : api.blog(String(slug))
    request.then((result) => {
      if ('redirectSlug' in result) { window.location.replace(`/blog/${result.redirectSlug}`); return }
      setPost(result); setError('')
    }).catch((reason) => setError(reason.message))
  }, [previewId, slug])
  const origin = window.location.origin
  const canonical = post ? pageCanonical(post, origin) : `${origin}/blog`
  const structured = post ? [{ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.metaDescription || post.excerpt, image: post.featuredImage ? new URL(post.featuredImage, origin).toString() : undefined, datePublished: post.publishedAt, dateModified: post.updatedAt, author: { '@type': 'Organization', name: post.author }, publisher: { '@type': 'Organization', name: 'Luna Event Planners' }, mainEntityOfPage: canonical }, { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` }, { '@type': 'ListItem', position: 2, name: 'Blog', item: `${origin}/blog` }, { '@type': 'ListItem', position: 3, name: post.title, item: canonical }] }] : []
  usePageSeo(post ? `${post.seoTitle || post.title}` : 'Luna Journal', post?.metaDescription || post?.excerpt || 'Event planning inspiration from Luna Event Planners.', canonical, post?.featuredImage, structured)
  if (error) return <BlogShell content={content}><section className="blog-not-found"><h1>That story isn’t available.</h1><p>{error}</p><a className="button" href="/blog"><ArrowLeft />Return to the journal</a></section></BlogShell>
  if (!post) return <BlogShell content={content}><p className="blog-state">Preparing the article…</p></BlogShell>
  return <BlogShell content={content}>{previewId && <div className="blog-preview-notice">Private admin preview · {post.status}</div>}<article className="blog-article"><header><a href="/blog"><ArrowLeft />Luna Journal</a><p>{post.category || 'Planning notes'} · {post.publishedAt ? formatDate(post.publishedAt) : 'Not published'}</p><h1>{post.title}</h1><div className="blog-byline"><span>By {post.author}</span>{post.updatedAt !== post.publishedAt && <span>Updated {formatDate(post.updatedAt)}</span>}</div></header><figure><img src={post.featuredImage} width={post.featuredImageWidth || undefined} height={post.featuredImageHeight || undefined} alt={post.imageAlt} /><figcaption>{post.imageAlt}</figcaption></figure><BlogContent value={post.content} /><aside className="blog-article-cta"><h2>Planning something meaningful?</h2><p>Tell Luna about your event and we’ll help shape the details.</p><a className="button" href="/#contact">Plan Your Event<ArrowRight /></a></aside></article></BlogShell>
}
