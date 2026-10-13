import { zonedKey } from './theme-scheduler.mjs'

export const blogStatuses = new Set(['draft', 'scheduled', 'published', 'unpublished'])

export const blogSlugify = (value) => String(value || '').toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120)
export const cleanBlogText = (value, max = 5000) => String(value ?? '').replace(/[<>\u0000]/g, '').trim().slice(0, max)
export const cleanMarkdown = (value, max = 50_000) => String(value ?? '').replace(/<\/?(?:script|style|iframe|object|embed)[^>]*>/gi, '').replace(/[\u0000]/g, '').trim().slice(0, max)

export function safeCanonical(value) {
  if (!value) return ''
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' ? url.toString() : ''
  } catch { return '' }
}

export function validateBlog(post, posts, currentId = '') {
  if (!post.title) return 'Blog title is required.'
  if (!post.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)) return 'Use a valid lowercase URL slug.'
  if (posts.some((item) => item.id !== currentId && item.slug === post.slug)) return 'That URL slug is already in use.'
  if (post.canonicalUrl && !safeCanonical(post.canonicalUrl)) return 'Canonical URL must be a valid HTTPS address.'
  if (post.status === 'published' || post.status === 'scheduled') {
    if (!post.excerpt) return 'An excerpt is required before publishing.'
    if (!post.content) return 'Blog content is required before publishing.'
    if (!post.featuredImage) return 'A featured image is required before publishing.'
    if (!post.imageAlt) return 'Featured-image alternative text is required before publishing.'
  }
  if (post.status === 'scheduled' && !post.scheduledAt) return 'Choose a publication date and time.'
  return ''
}

export function normalizeBlog(input, existing = {}, now = new Date()) {
  const title = cleanBlogText(input.title, 180)
  const status = blogStatuses.has(input.status) ? input.status : existing.status || 'draft'
  const next = {
    ...existing,
    title,
    slug: blogSlugify(input.slug || title),
    excerpt: cleanBlogText(input.excerpt, 500),
    content: cleanMarkdown(input.content),
    featuredImage: cleanBlogText(input.featuredImage, 500),
    featuredImageWidth: Math.max(0, Number(input.featuredImageWidth || 0)),
    featuredImageHeight: Math.max(0, Number(input.featuredImageHeight || 0)),
    imageAlt: cleanBlogText(input.imageAlt, 240),
    seoTitle: cleanBlogText(input.seoTitle || title, 180),
    metaDescription: cleanBlogText(input.metaDescription || input.excerpt, 320),
    canonicalUrl: input.canonicalUrl ? safeCanonical(input.canonicalUrl) : '',
    author: cleanBlogText(input.author || existing.author || 'Luna Event Planners', 120),
    category: cleanBlogText(input.category, 100),
    tags: Array.isArray(input.tags) ? [...new Set(input.tags.map((tag) => cleanBlogText(tag, 60)).filter(Boolean))].slice(0, 12) : [],
    status,
    scheduledAt: status === 'scheduled' ? cleanBlogText(input.scheduledAt, 30) : '',
    scheduleTimezone: cleanBlogText(input.scheduleTimezone || existing.scheduleTimezone || 'Asia/Kolkata', 80),
    updatedAt: now.toISOString(),
  }
  if (status === 'published' && existing.status !== 'published') next.publishedAt = now.toISOString()
  if (status !== 'published' && status !== 'unpublished') next.publishedAt = existing.publishedAt || ''
  return next
}

export function promoteScheduledPosts(posts, now = new Date()) {
  let changed = false
  const next = posts.map((post) => {
    if (post.status !== 'scheduled' || !post.scheduledAt) return post
    const current = zonedKey(now, post.scheduleTimezone || 'Asia/Kolkata')
    if (current < post.scheduledAt.slice(0, 16)) return post
    changed = true
    return { ...post, status: 'published', publishedAt: post.publishedAt || now.toISOString(), updatedAt: now.toISOString() }
  })
  return { posts: next, changed }
}

export const publicBlog = (post) => post.status === 'published' && Boolean(post.publishedAt)

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

function safeLink(value) {
  const link = String(value || '').trim()
  if (link.startsWith('/') || link.startsWith('#')) return link
  try { const url = new URL(link); return ['https:', 'http:'].includes(url.protocol) ? url.toString() : '' } catch { return '' }
}

function inlineMarkdown(value) {
  let escaped = escapeHtml(value)
  escaped = escaped.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, src) => {
    const safe = safeLink(src)
    return safe ? `<img src="${escapeHtml(safe)}" alt="${escapeHtml(alt)}" loading="lazy">` : escapeHtml(alt)
  })
  escaped = escaped.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, href) => {
    const safe = safeLink(href)
    return safe ? `<a href="${escapeHtml(safe)}"${safe.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>` : label
  })
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  escaped = escaped.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  return escaped
}

export function renderMarkdownHtml(markdown) {
  const lines = cleanMarkdown(markdown).split(/\r?\n/)
  const output = []
  let list = ''
  const closeList = () => { if (list) { output.push(`</${list}>`); list = '' } }
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) { closeList(); continue }
    const heading = line.match(/^(#{2,4})\s+(.+)$/)
    if (heading) { closeList(); const level = heading[1].length; output.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`); continue }
    const unordered = line.match(/^[-*]\s+(.+)$/)
    if (unordered) { if (list !== 'ul') { closeList(); list = 'ul'; output.push('<ul>') } output.push(`<li>${inlineMarkdown(unordered[1])}</li>`); continue }
    const ordered = line.match(/^\d+\.\s+(.+)$/)
    if (ordered) { if (list !== 'ol') { closeList(); list = 'ol'; output.push('<ol>') } output.push(`<li>${inlineMarkdown(ordered[1])}</li>`); continue }
    closeList()
    output.push(`<p>${inlineMarkdown(line)}</p>`)
  }
  closeList()
  return output.join('\n')
}

export const xmlEscape = (value) => escapeHtml(value)
