import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import multer from 'multer'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node'
import { defaultThemes, defaultThemeSettings } from './themes.mjs'
import { resolveTheme, themeRuntime, validateThemeSchedules } from './theme-scheduler.mjs'
import { blogSlugify, cleanBlogText, escapeHtml, normalizeBlog, promoteScheduledPosts, publicBlog, renderMarkdownHtml, validateBlog, xmlEscape } from './blog-utils.mjs'
import { createLunaBlogMcpServer } from './luna-blog-mcp.mjs'
import { createMcpOAuthRouter, verifyMcpAccessToken } from './mcp-oauth.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = path.join(root, 'data')
const contentFile = path.join(dataDir, 'content.json')
const enquiriesFile = path.join(dataDir, 'enquiries.json')
const blogsFile = path.join(dataDir, 'blogs.json')
const defaultsFile = path.join(root, 'server', 'default-content.json')
const uploadsDir = path.join(root, 'public', 'uploads')
const blogUploadsDir = process.env.BLOG_UPLOADS_DIR ? path.resolve(process.env.BLOG_UPLOADS_DIR) : path.join(uploadsDir, 'blog')
const port = Number(process.env.API_PORT || 8787)
const adminPassword = process.env.ADMIN_PASSWORD
const sessionSecret = process.env.SESSION_SECRET || (process.env.NODE_ENV === 'production' ? '' : crypto.randomBytes(32).toString('hex'))
const supabaseUrl = String(process.env.SUPABASE_URL || '')
const supabaseServiceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '')
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null
const storageBucket = process.env.SUPABASE_STORAGE_BUCKET || 'luna-public'
const healthCheckSecret = String(process.env.HEALTH_CHECK_SECRET || '')
const healthTimeoutMs = Math.min(10_000, Math.max(1_000, Number(process.env.HEALTH_CHECK_TIMEOUT_MS || 5_000)))

if (!adminPassword) throw new Error('ADMIN_PASSWORD is required. Copy .env.example to .env for local development.')
if (process.env.NODE_ENV === 'production' && !sessionSecret) throw new Error('SESSION_SECRET is required in production.')
if (process.env.NODE_ENV === 'production' && !supabase) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in production.')
if (process.env.NODE_ENV === 'production' && !process.env.SITE_ORIGIN && !process.env.VERCEL_PROJECT_PRODUCTION_URL) throw new Error('SITE_ORIGIN is required in production.')
if (process.env.NODE_ENV === 'production' && !process.env.SCHEDULER_SECRET && !process.env.CRON_SECRET) throw new Error('SCHEDULER_SECRET or CRON_SECRET is required in production.')

if (!supabase) {
  await fs.mkdir(dataDir, { recursive: true })
  await fs.mkdir(uploadsDir, { recursive: true })
  await fs.mkdir(blogUploadsDir, { recursive: true })
}

async function readLocalJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch { return fallback }
}

const documentKey = (file) => file === contentFile ? 'content' : file === enquiriesFile ? 'enquiries' : file === blogsFile ? 'blogs' : ''

async function readJson(file, fallback) {
  const key = documentKey(file)
  if (!supabase || !key) return readLocalJson(file, fallback)
  const { data, error } = await supabase.from('luna_documents').select('value').eq('key', key).maybeSingle()
  if (error) throw error
  return data?.value ?? fallback
}

async function writeJson(file, value) {
  const key = documentKey(file)
  if (supabase && key) {
    const { error } = await supabase.from('luna_documents').upsert({ key, value, updated_at: new Date().toISOString() })
    if (error) throw error
    return
  }
  const temp = `${file}.${crypto.randomUUID()}.tmp`
  await fs.writeFile(temp, JSON.stringify(value, null, 2), 'utf8')
  await fs.rename(temp, file)
}

const defaults = await readLocalJson(defaultsFile, {})
const [savedContent, savedEnquiries, savedBlogs] = await Promise.all([
  readJson(contentFile, {}),
  readJson(enquiriesFile, null),
  readJson(blogsFile, null),
])
const slugify = (value) => String(value || '').toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const fallbackRequirements = [
  { id: 'requirement-catering', label: 'Food & Catering', visible: true },
  { id: 'requirement-design', label: 'Event Design', visible: true },
]
const builtInPhotoMetadata = {
  '/assets/gallery-weddings.jpg': { width: 1400, height: 931 },
  '/assets/gallery-corporate.jpg': { width: 1400, height: 904 },
  '/assets/gallery-birthdays.jpg': { width: 1400, height: 2037 },
  '/assets/gallery-social.jpg': { width: 1400, height: 935 },
}
function migrateContent(source) {
  const content = structuredClone(source)
  content.eventRequirements = Array.isArray(content.eventRequirements) ? content.eventRequirements : structuredClone(fallbackRequirements)
  const savedThemes = Array.isArray(content.themes) ? content.themes : []
  const savedById = new Map(savedThemes.map((item) => [item.id, item]))
  const upgradingThemeEffects = Number(content.themeSettings?.effectsVersion || 0) < 1
  content.themes = [
    ...defaultThemes.map((item) => {
      const saved = savedById.get(item.id) || {}
      const migrated = { ...item, ...saved }
      if (upgradingThemeEffects) migrated.cursorEffect = item.cursorEffect
      if (item.id === 'evergreen' && saved.entranceAnimationEnabled === undefined && saved.entranceType === 'none') {
        migrated.entranceType = 'light-sweep'
        migrated.entranceDuration = 1350
      }
      return migrated
    }),
    ...savedThemes.filter((item) => !defaultThemes.some((base) => base.id === item.id)).map((item) => ({ cursorEffectEnabled: true, entranceAnimationEnabled: true, cursorEffect: 'theme-sparkle', ...item })),
  ]
  content.themeSettings = { ...structuredClone(defaultThemeSettings), ...(content.themeSettings || {}) }
  content.themeSettings.effectsVersion = 1
  content.testimonialsSection = content.testimonialsSection || { label: 'Testimonials', heading: 'What Our Clients Say', note: '' }
  if (content.testimonialsSection.note === 'Sample content. Replace with authorized reviews before launch.') content.testimonialsSection.note = ''
  content.testimonials = (Array.isArray(content.testimonials) ? content.testimonials : []).filter((item) => !(item?.name === 'Sample client review' && ['testimonial-1', 'testimonial-2'].includes(item?.id)))
  // Older admin builds could leave an indefinite manual theme behind while
  // automatic scheduling was enabled. Clear that contradictory stale state.
  if (content.themeSettings.automaticEnabled && content.themeSettings.manualThemeId && !content.themeSettings.manualOverrideUntil) {
    content.themeSettings.manualThemeId = ''
  }
  delete content.activeTheme
  delete content.themeRuntime
  content.navigation = content.navigation || { items: [], ctaLabel: 'Plan Your Event', ctaDestination: 'enquiry' }
  content.navigation.items = Array.isArray(content.navigation.items) ? content.navigation.items : []
  content.navigation.items = content.navigation.items.filter((item, index, items) => items.findIndex((candidate) => candidate.id === item.id || candidate.destination === item.destination) === index)
  if (!content.navigation.items.some((item) => item.destination === '/blog')) {
    const blogLink = { id: 'nav-blog', label: 'Blog', destination: '/blog', visible: true }
    const contactIndex = content.navigation.items.findIndex((item) => item.id === 'nav-contact')
    if (contactIndex >= 0) content.navigation.items.splice(contactIndex, 0, blogLink)
    else content.navigation.items.push(blogLink)
  }
  content.gallery = (content.gallery || []).map((category) => {
    const slug = category.slug || slugify(category.category || category.title)
    const sourceImages = Array.isArray(category.images) ? category.images : category.image ? [{ id: `${category.id}-cover`, url: category.image, visible: true, featured: Boolean(category.featured) }] : []
    const images = sourceImages.map((photo) => {
      const url = photo.url || photo.image || ''
      const builtIn = builtInPhotoMetadata[url]
      const width = builtIn?.width || Number(photo.width) || 1600
      const height = builtIn?.height || Number(photo.height) || 1000
      const ratio = width / height
      const orientation = Math.abs(ratio - 1) < .08 ? 'Square' : ratio > 1.75 ? 'Panoramic' : ratio > 1 ? 'Landscape' : 'Portrait'
      return { ...photo, url, width, height, ratio: Number(ratio.toFixed(3)), orientation }
    })
    return { ...category, slug, destination: `/gallery/${slug}`, images }
  })
  return content
}

function decorateContent(content, req, now = new Date()) {
  const requestedPreview = typeof req?.query?.themePreview === 'string' && isAdminRequest(req) ? req.query.themePreview : ''
  const resolved = resolveTheme(content, now, requestedPreview)
  return { ...content, activeTheme: resolved.theme, themeRuntime: themeRuntime(content, resolved, now, Boolean(requestedPreview)) }
}
const initialContent = migrateContent(Object.keys(savedContent).length ? savedContent : defaults)
await Promise.all([
  (!Object.keys(savedContent).length || JSON.stringify(initialContent) !== JSON.stringify(savedContent)) ? writeJson(contentFile, initialContent) : null,
  !Array.isArray(savedEnquiries) ? writeJson(enquiriesFile, []) : null,
  !Array.isArray(savedBlogs) ? writeJson(blogsFile, []) : null,
])

async function readPromotedBlogs(now = new Date()) {
  const current = await readJson(blogsFile, [])
  const promoted = promoteScheduledPosts(Array.isArray(current) ? current : [], now)
  if (promoted.changed) await writeJson(blogsFile, promoted.posts)
  return promoted.posts
}

function siteOrigin(req) {
  const configured = String(process.env.SITE_ORIGIN || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).trim().replace(/\/$/, '')
  if (configured) {
    try {
      const url = new URL(configured)
      if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') throw new Error('SITE_ORIGIN must use HTTPS in production.')
      return url.origin
    } catch (error) { throw new Error(error.message || 'SITE_ORIGIN is invalid.') }
  }
  if (process.env.NODE_ENV === 'production') throw new Error('SITE_ORIGIN is required in production.')
  return `${req.protocol}://${req.get('host')}`
}

const absoluteUrl = (origin, value) => value ? new URL(value, origin).toString() : ''
const publicPost = (post, origin) => ({ ...post, url: `${origin}/blog/${encodeURIComponent(post.slug)}`, canonicalUrl: post.canonicalUrl || `${origin}/blog/${encodeURIComponent(post.slug)}` })
function validateCanonicalOrigin(post) {
  if (!post.canonicalUrl || !process.env.SITE_ORIGIN) return ''
  try {
    return new URL(post.canonicalUrl).origin === new URL(process.env.SITE_ORIGIN).origin
      ? ''
      : `Canonical URL must use ${new URL(process.env.SITE_ORIGIN).origin}.`
  } catch { return 'Canonical URL must be a valid HTTPS address.' }
}

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '2mb' }))

async function recordMcpAudit({ clientId, tool, action, status, targetId = '', details = {} }) {
  if (!supabase) return false
  const safeDetails = JSON.parse(JSON.stringify(details, (_key, value) => typeof value === 'string' ? value.slice(0, 1000) : value))
  const { error } = await supabase.from('luna_mcp_audit').insert({ client_id: String(clientId || 'unknown').slice(0, 160), tool: String(tool || 'unknown').slice(0, 120), action, status, target_id: String(targetId || '').slice(0, 160), details: safeDetails })
  if (error) throw error
  return true
}

if (supabase) app.use(createMcpOAuthRouter({ supabase, adminPassword, originFor: siteOrigin, recordAudit: recordMcpAudit }))

const mcpRateLimits = new Map()
function mcpRateAllowed(key) {
  const now = Date.now()
  const entry = mcpRateLimits.get(key)
  if (!entry || entry.until <= now) {
    mcpRateLimits.set(key, { count: 1, until: now + 60_000 })
    return true
  }
  entry.count += 1
  return entry.count <= 120
}

app.options('/mcp', (_req, res) => res.status(204).set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, MCP-Protocol-Version', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' }).end())
app.all('/mcp', async (req, res) => {
  const origin = siteOrigin(req)
  res.set('Access-Control-Allow-Origin', '*')
  if (!supabase) return res.status(503).json({ error: 'MCP OAuth storage is not configured.' })
  const auth = await verifyMcpAccessToken(supabase, req.get('authorization'))
  if (!auth) {
    res.set('WWW-Authenticate', `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`)
    return res.status(401).json({ error: 'A valid MCP OAuth access token is required.' })
  }
  if (!mcpRateAllowed(`${auth.clientId}:${req.ip}`)) return res.status(429).json({ error: 'MCP request rate limit exceeded.' })
  req.auth = auth
  const mcp = createLunaBlogMcpServer({
    scopes: auth.scopes,
    clientId: auth.clientId,
    loadPosts: () => readPromotedBlogs(),
    savePosts: (posts) => writeJson(blogsFile, posts),
    loadPublishRuns: async () => {
      const { data, error } = await supabase.from('luna_blog_publish_runs').select('checked_at,status,published_count,error_category').order('checked_at', { ascending: false }).limit(20)
      if (error) throw error
      return data || []
    },
    recordAudit: recordMcpAudit,
    siteOrigin: origin,
  })
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => transport.close().catch(() => undefined))
  try {
    await mcp.connect(transport)
    await transport.handleRequest(req, res, req.body)
  } catch (error) {
    await recordMcpAudit({ clientId: auth.clientId, tool: 'mcp_transport', action: 'read', status: 'failed', details: { error: error.message } }).catch(() => undefined)
    if (!res.headersSent) res.status(500).json({ error: 'MCP request failed.' })
  }
})

app.get('/docs/luna-blog-mcp', (req, res) => res.json({
  name: 'Luna Blog Management MCP',
  endpoint: `${siteOrigin(req)}/mcp`,
  authentication: 'OAuth 2.1 authorization code flow with PKCE S256',
  scopes: ['luna.blog.read', 'luna.blog.write', 'luna.blog.publish'],
  safety: 'Publishing, scheduling, deletion, and changes to public records require explicit approval fields.',
}))

function cookieValue(req, name) {
  const match = String(req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : ''
}

function adminToken(timestamp = Date.now()) {
  const value = String(timestamp)
  return `${value}.${crypto.createHmac('sha256', sessionSecret).update(value).digest('hex')}`
}

function isAdminRequest(req) {
  const [timestamp, signature] = cookieValue(req, 'luna_admin').split('.')
  if (!timestamp || !signature || Date.now() - Number(timestamp) > 8 * 60 * 60 * 1000) return false
  const expected = crypto.createHmac('sha256', sessionSecret).update(timestamp).digest('hex')
  const supplied = Buffer.from(signature)
  const valid = Buffer.from(expected)
  return supplied.length === valid.length && crypto.timingSafeEqual(supplied, valid)
}

function setAdminCookie(res, value, maxAge = 8 * 60 * 60) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader('Set-Cookie', `luna_admin=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`)
}

function requireAdmin(req, res, next) {
  if (isAdminRequest(req)) return next()
  res.status(401).json({ error: 'Authentication required.' })
}

function validateOrigin(req, res, next) {
  const origin = req.get('origin')
  const configured = String(process.env.SITE_ORIGIN || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/$/, '')
  const forwardedProtocol = String(req.get('x-forwarded-proto') || req.protocol).split(',')[0].trim()
  const requestOrigin = `${forwardedProtocol}://${req.get('host')}`.replace(/\/$/, '')
  if (!origin || origin === configured || origin === requestOrigin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return next()
  res.status(403).json({ error: 'Origin not allowed.' })
}

function safeText(value, max = 2000) {
  return String(value ?? '').replace(/[<>]/g, '').trim().slice(0, max)
}

function validateTestimonials(content) {
  if (!Array.isArray(content.testimonials)) return 'Testimonials must be a valid list.'
  if (content.testimonials.length > 100) return 'Testimonials cannot exceed 100 records.'
  const ids = new Set()
  for (const testimonial of content.testimonials) {
    const id = String(testimonial?.id || '').trim()
    if (!id) return 'Every testimonial must have an ID.'
    if (ids.has(id)) return `Duplicate testimonial ID: ${id}`
    ids.add(id)
    if (testimonial.visible && (!String(testimonial.name || '').trim() || !String(testimonial.text || '').trim())) return `Visible testimonial ${id} requires a client name and testimonial text.`
  }
  return ''
}

function contentForViewer(content, req) {
  if (isAdminRequest(req)) return content
  return { ...content, testimonials: (content.testimonials || []).filter((item) => item.visible) }
}

const attempts = new Map()
app.post('/api/admin/login', validateOrigin, (req, res) => {
  const key = req.ip
  const current = attempts.get(key) || { count: 0, resetAt: Date.now() + 10 * 60_000 }
  if (Date.now() > current.resetAt) { current.count = 0; current.resetAt = Date.now() + 10 * 60_000 }
  if (current.count >= 10) return res.status(429).json({ error: 'Too many attempts. Try again later.' })
  const provided = Buffer.from(String(req.body?.password || ''))
  const expected = Buffer.from(adminPassword)
  const valid = provided.length === expected.length && crypto.timingSafeEqual(provided, expected)
  if (!valid) { current.count += 1; attempts.set(key, current); return res.status(401).json({ error: 'Incorrect password.' }) }
  attempts.delete(key)
  setAdminCookie(res, adminToken())
  res.json({ authenticated: true })
})

app.post('/api/admin/logout', requireAdmin, validateOrigin, (_req, res) => { setAdminCookie(res, '', 0); res.json({ authenticated: false }) })
app.get('/api/admin/session', (req, res) => res.json({ authenticated: isAdminRequest(req) }))

app.get('/api/content', async (req, res) => {
  const queryStarted = performance.now()
  const content = migrateContent(await readJson(contentFile, defaults))
  res.set('Server-Timing', `supabase;dur=${(performance.now() - queryStarted).toFixed(1)}`)
  // This small CMS document changes independently of deployments. Revalidate it
  // on every navigation so Vercel never serves pre-publication testimonials.
  res.set('Cache-Control', req.query.themePreview ? 'private, no-store' : 'public, max-age=0, must-revalidate')
  res.set('CDN-Cache-Control', 'no-store')
  res.set('Vercel-CDN-Cache-Control', 'no-store')
  const decorated = decorateContent(contentForViewer(content, req), req)
  if (!decorated.themeRuntime.preview && content.themeSettings.lastResolvedThemeId !== decorated.activeTheme.id) {
    content.themeSettings.lastResolvedThemeId = decorated.activeTheme.id
    content.themeSettings.recentActivations = [{ id: crypto.randomUUID(), themeId: decorated.activeTheme.id, themeName: decorated.activeTheme.name, mode: decorated.themeRuntime.mode, at: decorated.themeRuntime.serverNow }, ...(content.themeSettings.recentActivations || [])].slice(0, 20)
    await writeJson(contentFile, content)
    return res.json(decorateContent(contentForViewer(content, req), req))
  }
  res.json(decorated)
})
app.get('/api/admin/content', requireAdmin, async (req, res) => {
  const content = migrateContent(await readJson(contentFile, defaults))
  res.set('Cache-Control', 'private, no-store')
  res.json(decorateContent(content, req))
})
app.put('/api/admin/content', requireAdmin, validateOrigin, async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Invalid content payload.' })
  const content = migrateContent(req.body)
  const overCapacity = (content.gallery || []).find((category) => !Array.isArray(category.images) || category.images.length > 50)
  if (overCapacity) return res.status(400).json({ error: `${overCapacity.title || 'A gallery'} exceeds the 50-image limit.` })
  const scheduleError = validateThemeSchedules(content)
  if (scheduleError) return res.status(400).json({ error: scheduleError })
  const testimonialError = validateTestimonials(content)
  if (testimonialError) return res.status(400).json({ error: testimonialError })
  content.updatedAt = new Date().toISOString()
  await writeJson(contentFile, content)
  const stored = migrateContent(await readJson(contentFile, defaults))
  const testimonialsVerified = stored.updatedAt === content.updatedAt && JSON.stringify(stored.testimonials) === JSON.stringify(content.testimonials)
  if (!testimonialsVerified) return res.status(500).json({ error: 'The testimonial update could not be verified in the CMS database. Nothing has been reported as published.' })
  res.set('Cache-Control', 'private, no-store')
  res.json({ content: decorateContent(stored, req), message: 'Changes published and verified.' })
})
app.post('/api/admin/content/reset', requireAdmin, validateOrigin, async (req, res) => {
  const next = migrateContent(defaults)
  next.updatedAt = new Date().toISOString()
  await writeJson(contentFile, next)
  res.json({ content: decorateContent(next, req), message: 'Default content restored.' })
})

app.get('/api/admin/blogs', requireAdmin, async (_req, res) => res.json(await readPromotedBlogs()))
app.get('/api/admin/blogs/:id', requireAdmin, async (req, res) => {
  const post = (await readPromotedBlogs()).find((item) => item.id === req.params.id)
  if (!post) return res.status(404).json({ error: 'Blog post not found.' })
  res.json(post)
})
app.post('/api/admin/blogs', requireAdmin, validateOrigin, async (req, res) => {
  const posts = await readPromotedBlogs()
  const now = new Date()
  const post = normalizeBlog(req.body || {}, {}, now)
  post.id = crypto.randomUUID()
  post.createdAt = now.toISOString()
  post.slugHistory = []
  const error = validateBlog(post, posts) || validateCanonicalOrigin(post)
  if (error) return res.status(400).json({ error })
  posts.unshift(post)
  const promoted = promoteScheduledPosts(posts, now).posts
  await writeJson(blogsFile, promoted)
  res.status(201).json(promoted.find((item) => item.id === post.id))
})
app.put('/api/admin/blogs/:id', requireAdmin, validateOrigin, async (req, res) => {
  const posts = await readPromotedBlogs()
  const index = posts.findIndex((item) => item.id === req.params.id)
  if (index < 0) return res.status(404).json({ error: 'Blog post not found.' })
  const existing = posts[index]
  const post = normalizeBlog(req.body || {}, existing)
  post.id = existing.id
  post.createdAt = existing.createdAt
  post.slugHistory = [...new Set([...(existing.slugHistory || []), ...(post.slug !== existing.slug ? [existing.slug] : [])])].filter((slug) => slug !== post.slug)
  const error = validateBlog(post, posts, existing.id) || validateCanonicalOrigin(post)
  if (error) return res.status(400).json({ error })
  posts[index] = post
  const promoted = promoteScheduledPosts(posts).posts
  await writeJson(blogsFile, promoted)
  res.json(promoted.find((item) => item.id === existing.id))
})
app.delete('/api/admin/blogs/:id', requireAdmin, validateOrigin, async (req, res) => {
  const posts = await readPromotedBlogs()
  const next = posts.filter((item) => item.id !== req.params.id)
  if (next.length === posts.length) return res.status(404).json({ error: 'Blog post not found.' })
  await writeJson(blogsFile, next)
  res.json({ deleted: true })
})

app.get('/api/blogs', async (req, res) => {
  const origin = siteOrigin(req)
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1)
  const limit = Math.min(24, Math.max(1, Number.parseInt(String(req.query.limit || '9'), 10) || 9))
  const posts = (await readPromotedBlogs()).filter(publicBlog).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
  const start = (page - 1) * limit
  res.json({ items: posts.slice(start, start + limit).map((post) => publicPost(post, origin)), page, limit, total: posts.length, pages: Math.max(1, Math.ceil(posts.length / limit)) })
})
app.get('/api/blogs/:slug', async (req, res) => {
  const posts = (await readPromotedBlogs()).filter(publicBlog)
  const post = posts.find((item) => item.slug === req.params.slug)
  if (post) return res.json(publicPost(post, siteOrigin(req)))
  const moved = posts.find((item) => (item.slugHistory || []).includes(req.params.slug))
  if (moved) return res.json({ redirectSlug: moved.slug })
  res.status(404).json({ error: 'Blog post not found.' })
})

app.all('/api/internal/blog-publish', async (req, res) => {
  const secret = String(process.env.SCHEDULER_SECRET || process.env.CRON_SECRET || '')
  if (!secret) return res.status(503).json({ error: 'Scheduler is not configured.' })
  const provided = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const expectedBuffer = Buffer.from(secret)
  const providedBuffer = Buffer.from(provided)
  const allowed = expectedBuffer.length === providedBuffer.length && crypto.timingSafeEqual(expectedBuffer, providedBuffer)
  if (!allowed) return res.status(401).json({ error: 'Scheduler authentication failed.' })
  const checkedAt = new Date().toISOString()
  try {
    const before = await readJson(blogsFile, [])
    const promoted = promoteScheduledPosts(Array.isArray(before) ? before : [])
    if (promoted.changed) await writeJson(blogsFile, promoted.posts)
    const published = promoted.posts.filter((post, index) => post.status === 'published' && before[index]?.status === 'scheduled').length
    if (supabase) await supabase.from('luna_blog_publish_runs').insert({ checked_at: checkedAt, status: 'success', published_count: published, error_category: 'none' })
    res.json({ published, checkedAt })
  } catch (error) {
    if (supabase) {
      try { await supabase.from('luna_blog_publish_runs').insert({ checked_at: checkedAt, status: 'failed', published_count: 0, error_category: healthErrorCategory(error) }) } catch { /* Preserve the scheduler error response. */ }
    }
    res.status(500).json({ error: 'Scheduled blog publication failed.', checkedAt })
  }
})

function secretMatches(expected, provided) {
  const expectedBuffer = Buffer.from(String(expected || ''))
  const providedBuffer = Buffer.from(String(provided || ''))
  return expectedBuffer.length > 0 && expectedBuffer.length === providedBuffer.length && crypto.timingSafeEqual(expectedBuffer, providedBuffer)
}

function healthErrorCategory(error) {
  const message = String(error?.message || error || '').toLowerCase()
  const status = Number(error?.status || error?.statusCode || 0)
  if (error?.name === 'AbortError' || message.includes('abort') || message.includes('timeout')) return 'timeout'
  if (status === 401 || status === 403 || message.includes('jwt') || message.includes('permission') || message.includes('authentication')) return 'authentication'
  if (message.includes('fetch') || message.includes('network') || message.includes('connect') || message.includes('unavailable')) return 'unavailable'
  return 'query_failed'
}

async function runDatabaseProbe(simulation = '') {
  const started = performance.now()
  if (simulation === 'timeout' && process.env.NODE_ENV !== 'production') return { ok: false, durationMs: healthTimeoutMs, errorCategory: 'timeout' }
  if (!supabase) return { ok: false, durationMs: 0, errorCategory: 'configuration' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), healthTimeoutMs)
  try {
    const { error } = await supabase.from('luna_documents').select('key', { count: 'exact', head: true }).abortSignal(controller.signal)
    if (error) throw error
    return { ok: true, durationMs: Math.max(0, Math.round(performance.now() - started)), errorCategory: 'none' }
  } catch (error) {
    return { ok: false, durationMs: Math.max(0, Math.round(performance.now() - started)), errorCategory: healthErrorCategory(error) }
  } finally { clearTimeout(timer) }
}

async function recordHealthCheck(result) {
  if (!supabase) return false
  const { error } = await supabase.from('luna_health_checks').insert({ checked_at: result.checkedAt, status: result.status, outcome: result.outcome, duration_ms: result.durationMs, attempts: result.attempts, error_category: result.errorCategory })
  if (error) return false
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000).toISOString()
  await supabase.from('luna_health_checks').delete().lt('checked_at', cutoff)
  return true
}

app.all('/api/internal/health-check', async (req, res) => {
  if (!healthCheckSecret) return res.status(503).json({ error: 'Health monitoring is not configured.' })
  const provided = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!secretMatches(healthCheckSecret, provided)) return res.status(401).json({ error: 'Health-check authentication failed.' })
  const simulation = String(req.get('x-health-simulation') || '')
  const first = await runDatabaseProbe(simulation)
  let final = first
  let attempts = 1
  if (!first.ok && first.errorCategory !== 'authentication' && first.errorCategory !== 'configuration') {
    await new Promise((resolve) => setTimeout(resolve, 750))
    final = await runDatabaseProbe(simulation)
    attempts = 2
  }
  const recovered = !first.ok && final.ok
  const result = {
    checkedAt: new Date().toISOString(),
    status: final.ok ? (recovered ? 'Degraded' : 'Healthy') : 'Unavailable',
    outcome: final.ok ? 'query_succeeded' : 'query_failed',
    durationMs: first.durationMs + (attempts === 2 ? final.durationMs : 0),
    attempts,
    errorCategory: final.ok ? (recovered ? first.errorCategory : 'none') : final.errorCategory,
  }
  const recorded = await recordHealthCheck(result).catch(() => false)
  const payload = { ...result, recorded }
  res.status(final.ok ? 200 : 503).json(payload)
})

app.get('/api/admin/health', requireAdmin, async (_req, res) => {
  if (!supabase) return res.status(503).json({ error: 'Supabase health monitoring is not configured.' })
  const { data, error } = await supabase.from('luna_health_checks').select('id,checked_at,status,outcome,duration_ms,attempts,error_category').order('checked_at', { ascending: false }).limit(42)
  if (error) return res.status(503).json({ error: 'Health history is currently unavailable.' })
  const checks = (data || []).map((item) => ({ id: item.id, checkedAt: item.checked_at, status: item.status, outcome: item.outcome, durationMs: item.duration_ms, attempts: item.attempts, errorCategory: item.error_category }))
  const lastSuccess = checks.find((item) => item.outcome === 'query_succeeded')
  const consecutiveFailures = checks.findIndex((item) => item.outcome === 'query_succeeded')
  const failureCount = consecutiveFailures < 0 ? checks.length : consecutiveFailures
  const latest = checks[0]
  const status = !latest ? 'Unknown' : latest.outcome === 'query_succeeded' ? latest.status : failureCount >= 2 ? 'Unavailable' : 'Degraded'
  const durations = checks.slice(0, 12).map((item) => item.durationMs)
  res.json({ status, lastSuccessfulCheck: lastSuccess?.checkedAt || '', lastAttemptedCheck: latest?.checkedAt || '', averageDurationMs: durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : 0, consecutiveFailures: failureCount, recentChecks: checks, latestErrorCategory: latest?.errorCategory || 'none' })
})

async function storeMedia(buffer, pathname, contentType, localDirectory = uploadsDir) {
  if (supabase) {
    const { error } = await supabase.storage.from(storageBucket).upload(pathname, buffer, { contentType, upsert: true, cacheControl: '31536000' })
    if (error) throw error
    return supabase.storage.from(storageBucket).getPublicUrl(pathname).data.publicUrl
  }
  await fs.mkdir(localDirectory, { recursive: true })
  await fs.writeFile(path.join(localDirectory, path.basename(pathname)), buffer)
  return `/uploads/${pathname}`
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } })
app.post('/api/admin/upload', requireAdmin, validateOrigin, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose an image to upload.' })
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(req.file.mimetype)) return res.status(415).json({ error: 'Use PNG, JPEG, or WebP.' })
  try {
    const image = sharp(req.file.buffer, { failOn: 'warning' }).rotate()
    const metadata = await image.metadata()
    if (!metadata.width || !metadata.height || metadata.width > 9000 || metadata.height > 9000) throw new Error('Unsupported dimensions')
    const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.webp`
    const optimized = await image.webp({ quality: 88 }).toBuffer()
    const url = await storeMedia(optimized, filename, 'image/webp')
    const ratio = metadata.width / metadata.height
    const orientation = Math.abs(ratio - 1) < .03 ? 'Square' : ratio > 1 ? 'Landscape' : 'Portrait'
    res.json({ url, width: metadata.width, height: metadata.height, ratio: Number(ratio.toFixed(3)), orientation })
  } catch { res.status(400).json({ error: 'The uploaded file is not a valid image.' }) }
})

const blogImageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } })
app.post('/api/admin/blog-image', requireAdmin, validateOrigin, blogImageUpload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a featured image.' })
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(req.file.mimetype)) return res.status(415).json({ error: 'Use PNG, JPEG, or WebP.' })
  try {
    const hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 24)
    const filename = `${hash}.webp`
    const image = sharp(req.file.buffer, { failOn: 'warning' }).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    const { data: optimized, info } = await image.webp({ quality: 86 }).toBuffer({ resolveWithObject: true })
    if (!info.width || !info.height || info.width > 9000 || info.height > 9000) throw new Error('Unsupported dimensions')
    const url = await storeMedia(optimized, `blog/${filename}`, 'image/webp', blogUploadsDir)
    res.json({ url, width: info.width, height: info.height, type: 'image/webp' })
  } catch { res.status(400).json({ error: 'The uploaded file is not a valid image.' }) }
})

app.get('/api/admin/image-backup', requireAdmin, async (req, res) => {
  const requestedUrl = String(req.query.url || '')
  const filename = String(req.query.filename || 'luna-image-backup').replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 180) || 'luna-image-backup'
  try {
    let buffer
    let contentType = 'application/octet-stream'
    if (requestedUrl.startsWith('/uploads/')) {
      const localPath = path.resolve(root, 'public', requestedUrl.slice(1))
      const allowedRoot = `${path.resolve(uploadsDir)}${path.sep}`
      if (!localPath.startsWith(allowedRoot)) return res.status(400).json({ error: 'That image is not available for backup.' })
      buffer = await fs.readFile(localPath)
    } else {
      const source = new URL(requestedUrl)
      const allowedOrigin = supabaseUrl ? new URL(supabaseUrl).origin : ''
      const allowedPrefix = `/storage/v1/object/public/${encodeURIComponent(storageBucket)}/`
      if (!allowedOrigin || source.origin !== allowedOrigin || !source.pathname.startsWith(allowedPrefix)) return res.status(400).json({ error: 'That image is not available for backup.' })
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 10_000)
      try {
        const response = await fetch(source, { signal: controller.signal })
        if (!response.ok) throw new Error('Storage download failed')
        const size = Number(response.headers.get('content-length') || 0)
        if (size > 30 * 1024 * 1024) return res.status(413).json({ error: 'The stored image is too large to download here.' })
        buffer = Buffer.from(await response.arrayBuffer())
        contentType = response.headers.get('content-type') || contentType
      } finally { clearTimeout(timer) }
    }
    if (buffer.length > 30 * 1024 * 1024) return res.status(413).json({ error: 'The stored image is too large to download here.' })
    res.set('Content-Type', contentType)
    res.set('Content-Disposition', `attachment; filename="${filename.replace(/"/g, '')}"`)
    res.set('Cache-Control', 'private, no-store')
    res.send(buffer)
  } catch { res.status(502).json({ error: 'The stored image could not be downloaded. Please try again.' }) }
})

const videoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 1 } })
app.post('/api/admin/theme-video', requireAdmin, validateOrigin, videoUpload.single('video'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose an MP4 or WebM video.' })
  const mp4 = req.file.mimetype === 'video/mp4' && req.file.buffer.subarray(4, 8).toString('ascii') === 'ftyp'
  const webm = req.file.mimetype === 'video/webm' && req.file.buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  if (!mp4 && !webm) return res.status(415).json({ error: 'Use a valid MP4 or WebM video up to 25 MB.' })
  const extension = mp4 ? 'mp4' : 'webm'
  const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${extension}`
  const url = await storeMedia(req.file.buffer, filename, req.file.mimetype)
  res.json({ url, size: req.file.size, type: req.file.mimetype })
})

const recentSubmissions = new Map()
app.post('/api/enquiries', validateOrigin, async (req, res) => {
  const content = migrateContent(await readJson(contentFile, defaults))
  const requestedServiceIds = Array.isArray(req.body?.selectedServiceIds) ? [...new Set(req.body.selectedServiceIds.map((value) => safeText(value, 120)))] : []
  const requestedRequirementIds = Array.isArray(req.body?.selectedRequirementIds) ? [...new Set(req.body.selectedRequirementIds.map((value) => safeText(value, 120)))] : []
  const activeServices = (content.services || []).filter((service) => service.visible)
  const activeRequirements = (content.eventRequirements || []).filter((requirement) => requirement.visible)
  const selectedServices = requestedServiceIds.map((id) => activeServices.find((service) => service.id === id)).filter(Boolean).map((service) => ({ id: service.id, name: service.title }))
  const eventRequirements = requestedRequirementIds.map((id) => activeRequirements.find((requirement) => requirement.id === id)).filter(Boolean).map((requirement) => ({ id: requirement.id, name: requirement.label }))
  const enquiry = {
    id: crypto.randomUUID(),
    name: safeText(req.body?.name, 120),
    email: safeText(req.body?.email, 180).toLowerCase(),
    phone: safeText(req.body?.phone, 40),
    // Preserve the legacy field for old admin views and exports, while new
    // submissions use the authoritative dynamic service catalogue.
    eventType: safeText(req.body?.eventType, 80) || selectedServices[0]?.name || '',
    eventDate: safeText(req.body?.eventDate, 20),
    location: safeText(req.body?.location, 180),
    guests: Number(req.body?.guests || 0) || null,
    selectedServices,
    eventRequirements,
    cateringRequirements: Array.isArray(req.body?.cateringRequirements) ? req.body.cateringRequirements.map((value) => safeText(value, 100)).filter(Boolean).slice(0, 12) : [],
    requirements: safeText(req.body?.requirements, 3000),
    message: safeText(req.body?.message, 3000),
    status: 'New',
    submittedAt: new Date().toISOString(),
  }
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enquiry.email)
  const phoneValid = /^[+()\d\s-]{7,24}$/.test(enquiry.phone)
  if (!enquiry.name || !emailValid || !phoneValid || !selectedServices.length || !eventRequirements.length) return res.status(400).json({ error: 'Complete all required fields and select at least one service and event requirement.' })
  if (selectedServices.length !== requestedServiceIds.length) return res.status(400).json({ error: 'One or more selected services are no longer available. Refresh and try again.' })
  if (eventRequirements.length !== requestedRequirementIds.length) return res.status(400).json({ error: 'One or more selected event requirements are no longer available. Refresh and try again.' })
  const cateringSelected = selectedServices.some((service) => /cater|food/i.test(`${service.id} ${service.name}`))
  if (!cateringSelected) enquiry.cateringRequirements = []
  const duplicateKey = `${req.ip}:${enquiry.email}:${requestedServiceIds.join(',')}:${requestedRequirementIds.join(',')}:${enquiry.requirements}`
  if (Date.now() - (recentSubmissions.get(duplicateKey) || 0) < 60_000) return res.status(409).json({ error: 'This enquiry was already received. Please wait before trying again.' })
  const enquiries = await readJson(enquiriesFile, [])
  enquiries.unshift(enquiry)
  await writeJson(enquiriesFile, enquiries)
  recentSubmissions.set(duplicateKey, Date.now())
  res.status(201).json({ id: enquiry.id, message: 'Thank you. Your enquiry has been saved.' })
})

app.get('/api/admin/enquiries', requireAdmin, async (_req, res) => res.json(await readJson(enquiriesFile, [])))
app.patch('/api/admin/enquiries/:id', requireAdmin, validateOrigin, async (req, res) => {
  const allowed = ['New', 'Contacted', 'In Discussion', 'Confirmed', 'Closed']
  const enquiries = await readJson(enquiriesFile, [])
  const item = enquiries.find((entry) => entry.id === req.params.id)
  if (!item) return res.status(404).json({ error: 'Enquiry not found.' })
  if (!allowed.includes(req.body?.status)) return res.status(400).json({ error: 'Invalid status.' })
  item.status = req.body.status
  item.updatedAt = new Date().toISOString()
  await writeJson(enquiriesFile, enquiries)
  res.json(item)
})
app.delete('/api/admin/enquiries/:id', requireAdmin, validateOrigin, async (req, res) => {
  const enquiries = await readJson(enquiriesFile, [])
  const next = enquiries.filter((entry) => entry.id !== req.params.id)
  if (next.length === enquiries.length) return res.status(404).json({ error: 'Enquiry not found.' })
  await writeJson(enquiriesFile, next)
  res.json({ deleted: true })
})
app.get('/api/admin/enquiries.csv', requireAdmin, async (_req, res) => {
  const rows = await readJson(enquiriesFile, [])
  const fields = ['name', 'email', 'phone', 'eventType', 'selectedServices', 'eventRequirements', 'eventDate', 'location', 'guests', 'cateringRequirements', 'requirements', 'message', 'status', 'submittedAt']
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const display = (row, field) => field === 'selectedServices' ? (row.selectedServices || []).map((item) => item.name).join('; ') : field === 'eventRequirements' ? (row.eventRequirements || []).map((item) => item.name).join('; ') : field === 'cateringRequirements' ? (row.cateringRequirements || []).join('; ') : row[field]
  res.type('text/csv').attachment('luna-enquiries.csv').send([fields.join(','), ...rows.map((row) => fields.map((field) => escape(display(row, field))).join(','))].join('\n'))
})

function seoDocument(template, { title, description, canonical, image = '', type = 'website', noindex = false, jsonLd = [], fallback = '' }) {
  let html = template
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
  html = html.replace(/<meta name="description" content="[^"]*"\s*\/?\s*>/i, `<meta name="description" content="${escapeHtml(description)}" />`)
  html = html.replace(/<meta property="og:title" content="[^"]*"\s*\/?\s*>/i, `<meta property="og:title" content="${escapeHtml(title)}" />`)
  html = html.replace(/<meta property="og:description" content="[^"]*"\s*\/?\s*>/i, `<meta property="og:description" content="${escapeHtml(description)}" />`)
  html = html.replace(/<meta property="og:type" content="[^"]*"\s*\/?\s*>/i, `<meta property="og:type" content="${escapeHtml(type)}" />`)
  html = html.replace(/<meta property="og:image" content="[^"]*"\s*\/?\s*>/i, image ? `<meta property="og:image" content="${escapeHtml(image)}" />` : '')
  const extras = [
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    noindex ? '<meta name="robots" content="noindex,nofollow" />' : '',
    ...jsonLd.map((item) => `<script type="application/ld+json">${JSON.stringify(item).replace(/</g, '\\u003c')}</script>`),
  ].filter(Boolean).join('\n')
  html = html.replace('</head>', `${extras}\n</head>`)
  if (fallback) html = html.replace('<div id="root"></div>', `<div id="root"></div><noscript>${fallback}</noscript>`)
  return html
}

async function sendSeoDocument(res, options, status = 200) {
  try {
    const template = await fs.readFile(path.join(root, 'dist', 'index.html'), 'utf8')
    res.status(status).type('html').send(seoDocument(template, options))
  } catch { res.status(503).type('text').send('The website build is not available yet.') }
}

function blogJsonLd(post, origin) {
  const canonical = post.canonicalUrl || `${origin}/blog/${encodeURIComponent(post.slug)}`
  return [
    {
      '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title,
      description: post.metaDescription || post.excerpt, image: absoluteUrl(origin, post.featuredImage),
      datePublished: post.publishedAt, dateModified: post.updatedAt, author: { '@type': 'Organization', name: post.author || 'Luna Event Planners' },
      publisher: { '@type': 'Organization', name: 'Luna Event Planners' }, mainEntityOfPage: canonical,
    },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${origin}/blog` },
        { '@type': 'ListItem', position: 3, name: post.title, item: canonical },
      ],
    },
  ]
}

app.get('/sitemap.xml', async (req, res) => {
  const origin = siteOrigin(req)
  const content = migrateContent(await readJson(contentFile, defaults))
  const posts = (await readPromotedBlogs()).filter(publicBlog)
  const urls = new Map()
  const add = (location, lastmod) => urls.set(location, lastmod)
  add(`${origin}/`, content.updatedAt)
  for (const gallery of content.gallery || []) if (gallery.visible && gallery.slug) add(`${origin}/gallery/${encodeURIComponent(gallery.slug)}`, content.updatedAt)
  add(`${origin}/blog`, posts[0]?.updatedAt || content.updatedAt)
  for (const post of posts) add(post.canonicalUrl || `${origin}/blog/${encodeURIComponent(post.slug)}`, post.updatedAt || post.publishedAt)
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...urls.entries()].map(([location, lastmod]) => `  <url><loc>${xmlEscape(location)}</loc>${lastmod ? `<lastmod>${xmlEscape(new Date(lastmod).toISOString())}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>`
  res.type('application/xml').send(xml)
})

app.get('/robots.txt', (req, res) => {
  const origin = siteOrigin(req)
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin/\nDisallow: /api/internal/\nSitemap: ${origin}/sitemap.xml\n`)
})

if (path.resolve(blogUploadsDir) !== path.resolve(path.join(uploadsDir, 'blog'))) app.use('/uploads/blog', express.static(blogUploadsDir, { fallthrough: false }))
app.use('/uploads', express.static(uploadsDir, { fallthrough: false }))
const dist = path.join(root, 'dist')
app.use(express.static(dist))
app.get('/blog/preview/:id', requireAdmin, async (req, res) => {
  const post = (await readPromotedBlogs()).find((item) => item.id === req.params.id)
  if (!post) return sendSeoDocument(res, { title: 'Preview not found | Luna Event Planners', description: 'This private preview is unavailable.', canonical: `${siteOrigin(req)}/blog`, noindex: true }, 404)
  const origin = siteOrigin(req)
  return sendSeoDocument(res, { title: `${post.title} | Preview`, description: post.excerpt || 'Private blog preview.', canonical: `${origin}/blog/preview/${post.id}`, image: absoluteUrl(origin, post.featuredImage), noindex: true })
})
app.get('/blog/:slug', async (req, res) => {
  const posts = (await readPromotedBlogs()).filter(publicBlog)
  const post = posts.find((item) => item.slug === req.params.slug)
  const origin = siteOrigin(req)
  if (!post) {
    const moved = posts.find((item) => (item.slugHistory || []).includes(req.params.slug))
    if (moved) return res.redirect(301, `/blog/${encodeURIComponent(moved.slug)}`)
    return sendSeoDocument(res, { title: 'Blog post not found | Luna Event Planners', description: 'The requested blog post could not be found.', canonical: `${origin}/blog`, noindex: true, fallback: '<main><h1>Blog post not found</h1><p><a href="/blog">Return to the blog</a></p></main>' }, 404)
  }
  const canonical = post.canonicalUrl || `${origin}/blog/${encodeURIComponent(post.slug)}`
  const fallback = `<main><article><p><a href="/blog">Luna Journal</a></p><h1>${escapeHtml(post.title)}</h1><p>${escapeHtml(post.excerpt)}</p>${post.featuredImage ? `<img src="${escapeHtml(post.featuredImage)}" alt="${escapeHtml(post.imageAlt)}">` : ''}${renderMarkdownHtml(post.content)}</article></main>`
  return sendSeoDocument(res, { title: post.seoTitle || post.title, description: post.metaDescription || post.excerpt, canonical, image: absoluteUrl(origin, post.featuredImage), type: 'article', jsonLd: blogJsonLd(post, origin), fallback })
})
app.get('/blog', async (req, res) => {
  const origin = siteOrigin(req)
  const posts = (await readPromotedBlogs()).filter(publicBlog).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
  const fallback = `<main><h1>Luna Journal</h1><p>Ideas and guidance for beautifully considered celebrations.</p><ul>${posts.map((post) => `<li><a href="/blog/${escapeHtml(post.slug)}">${escapeHtml(post.title)}</a><p>${escapeHtml(post.excerpt)}</p></li>`).join('')}</ul></main>`
  return sendSeoDocument(res, { title: 'Event Planning Journal | Luna Event Planners', description: 'Ideas, planning guidance and celebration inspiration from Luna Event Planners.', canonical: `${origin}/blog`, fallback })
})
app.get('/{*splat}', async (_req, res, next) => {
  try { await fs.access(path.join(dist, 'index.html')); res.sendFile(path.join(dist, 'index.html')) } catch { next() }
})
app.use((error, req, res, _next) => {
  if (error instanceof multer.MulterError) {
    const isVideo = req.originalUrl.includes('theme-video')
    return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? `${isVideo ? 'Video' : 'Image'} must be under ${isVideo ? '25' : '8'} MB.` : 'Upload failed.' })
  }
  console.error(error)
  res.status(500).json({ error: 'The server could not complete that request.' })
})

if (!process.env.VERCEL) app.listen(port, '127.0.0.1', () => console.log(`Luna API ready at http://127.0.0.1:${port}`))

export default app
