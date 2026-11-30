import { McpServer } from '@modelcontextprotocol/server'
import crypto from 'node:crypto'
import * as z from 'zod/v4'
import { blogSlugify, normalizeBlog, validateBlog } from './blog-utils.mjs'

const READ_SCOPE = 'luna.blog.read'
const WRITE_SCOPE = 'luna.blog.write'
const PUBLISH_SCOPE = 'luna.blog.publish'
export const MCP_SCOPES = [READ_SCOPE, WRITE_SCOPE, PUBLISH_SCOPE]

const textResult = (value, isError = false) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value, isError })
const security = (scopes) => ({ securitySchemes: [{ type: 'oauth2', scopes }], 'openai/toolInvocation/invoking': 'Working with Luna blogs…', 'openai/toolInvocation/invoked': 'Luna blog operation complete' })
const annotations = (readOnly = true, destructive = false) => ({ readOnlyHint: readOnly, destructiveHint: destructive, idempotentHint: readOnly, openWorldHint: false })

const identifierSchema = z.object({ id: z.string().min(1).describe('Blog UUID or exact slug') })
const filtersSchema = z.object({
  status: z.enum(['draft', 'scheduled', 'published', 'unpublished']).optional(),
  category: z.string().max(100).optional(),
  search: z.string().max(200).optional(),
  dateFrom: z.string().optional().describe('Inclusive ISO date or timestamp'),
  dateTo: z.string().optional().describe('Inclusive ISO date or timestamp'),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(50).default(20),
})

function findPost(posts, identifier) {
  return posts.find((post) => post.id === identifier || post.slug === identifier)
}

function dateInRange(post, from, to) {
  const value = post.publishedAt || post.scheduledAt || post.updatedAt || post.createdAt
  if (!value) return !from && !to
  const time = new Date(value).getTime()
  if (!Number.isFinite(time)) return false
  return (!from || time >= new Date(from).getTime()) && (!to || time <= new Date(to).getTime())
}

function actualSeoAudit(post, posts) {
  const publishCandidate = { ...post, status: 'published' }
  const validationError = validateBlog(publishCandidate, posts, post.id)
  const checks = [
    { id: 'title', passed: Boolean(post.title), message: post.title ? 'Title is present.' : 'Blog title is required.' },
    { id: 'slug', passed: Boolean(post.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)), message: 'Slug uses the CMS lowercase-hyphen format.' },
    { id: 'unique_slug', passed: !posts.some((item) => item.id !== post.id && item.slug === post.slug), message: 'Slug is unique in the Luna CMS.' },
    { id: 'excerpt', passed: Boolean(post.excerpt), message: post.excerpt ? 'Excerpt is present.' : 'Excerpt is required before publishing.' },
    { id: 'content', passed: Boolean(post.content), message: post.content ? 'Article content is present.' : 'Article content is required before publishing.' },
    { id: 'featured_image', passed: Boolean(post.featuredImage), message: post.featuredImage ? 'Featured image is present.' : 'Featured image is required before publishing.' },
    { id: 'image_alt', passed: Boolean(post.imageAlt), message: post.imageAlt ? 'Featured-image alt text is present.' : 'Image alt text is required before publishing.' },
    { id: 'canonical_url', passed: !post.canonicalUrl || /^https:\/\//i.test(post.canonicalUrl), message: post.canonicalUrl ? 'Canonical URL uses HTTPS.' : 'No optional canonical override is set.' },
  ]
  return {
    engine: 'Luna CMS publication validation',
    score: null,
    configuredThreshold: null,
    approvalEligibility: null,
    publishValidationPassed: !validationError,
    validationError: validationError || null,
    passedChecks: checks.filter((check) => check.passed),
    failedChecks: checks.filter((check) => !check.passed),
    warnings: ['Luna currently has no configured numeric technical SEO scoring engine or approval threshold. No score has been invented.'],
  }
}

export function createLunaBlogMcpServer({ scopes, clientId, loadPosts, savePosts, loadPublishRuns, recordAudit, siteOrigin }) {
  const server = new McpServer({ name: 'luna-blog-management', version: '1.0.0' }, { capabilities: { tools: {} } })
  const requireScope = (scope) => { if (!scopes.includes(scope)) throw new Error(`OAuth scope required: ${scope}`) }
  const audit = async (tool, action, status, targetId = '', details = {}) => recordAudit({ clientId, tool, action, status, targetId, details }).catch(() => undefined)
  const run = (tool, scope, action, handler) => async (args) => {
    try { requireScope(scope); const value = await handler(args); await audit(tool, action, 'success', value?.id || args?.id || '', { resultStatus: value?.status || 'ok' }); return textResult(value) }
    catch (error) { const message = error instanceof Error ? error.message : 'Blog operation failed.'; await audit(tool, action, message.startsWith('OAuth scope') ? 'rejected' : 'failed', args?.id || '', { error: message }); return textResult({ error: message }, true) }
  }
  const register = (name, description, schema, scope, action, handler, readOnly = true, destructive = false) => {
    if (!scopes.includes(scope)) return
    const securitySchemes = [{ type: 'oauth2', scopes: [scope] }]
    server.registerTool(name, { title: name.replaceAll('_', ' '), description, inputSchema: schema, annotations: annotations(readOnly, destructive), securitySchemes, _meta: security([scope]) }, run(name, scope, action, handler))
  }

  register('list_blog_posts', 'List actual Luna CMS blog records with status, category, date, search and pagination filters.', filtersSchema, READ_SCOPE, 'read', async (args) => {
    const posts = await loadPosts(); const search = String(args.search || '').toLowerCase()
    const filtered = posts.filter((post) => (!args.status || post.status === args.status) && (!args.category || post.category.toLowerCase() === args.category.toLowerCase()) && (!search || `${post.title} ${post.slug} ${post.excerpt} ${post.category} ${(post.tags || []).join(' ')}`.toLowerCase().includes(search)) && dateInRange(post, args.dateFrom, args.dateTo))
    const start = (args.page - 1) * args.limit
    return { total: filtered.length, page: args.page, limit: args.limit, pages: Math.max(1, Math.ceil(filtered.length / args.limit)), items: filtered.slice(start, start + args.limit) }
  })
  register('get_blog_post', 'Retrieve a complete Luna blog record by UUID or slug.', identifierSchema, READ_SCOPE, 'read', async ({ id }) => { const post = findPost(await loadPosts(), id); if (!post) throw new Error('Blog post not found.'); return post })
  register('get_blog_publishing_status', 'Return the actual CMS publishing state and timestamps for one blog.', identifierSchema, READ_SCOPE, 'read', async ({ id }) => { const post = findPost(await loadPosts(), id); if (!post) throw new Error('Blog post not found.'); return { id: post.id, title: post.title, slug: post.slug, status: post.status, scheduledAt: post.scheduledAt || '', scheduleTimezone: post.scheduleTimezone || 'Asia/Kolkata', publishedAt: post.publishedAt || '', updatedAt: post.updatedAt } })
  register('list_scheduled_blogs', 'List actual scheduled blogs in chronological order.', z.object({ dateFrom: z.string().optional(), dateTo: z.string().optional() }), READ_SCOPE, 'read', async ({ dateFrom, dateTo }) => ({ timezone: 'Asia/Kolkata', items: (await loadPosts()).filter((post) => post.status === 'scheduled' && dateInRange({ ...post, publishedAt: '' }, dateFrom, dateTo)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)) }))
  register('list_blog_categories', 'List categories currently used by real Luna CMS blog records.', z.object({}), READ_SCOPE, 'read', async () => { const posts = await loadPosts(); return { categories: [...new Set(posts.map((post) => post.category).filter(Boolean))].sort(), source: 'existing Luna blog records' } })
  register('audit_blog_article', 'Run the actual Luna CMS publication validation. Luna has no numeric SEO scorer, so score and threshold are returned as null.', identifierSchema, READ_SCOPE, 'read', async ({ id }) => { const posts = await loadPosts(); const post = findPost(posts, id); if (!post) throw new Error('Blog post not found.'); return { id: post.id, title: post.title, ...actualSeoAudit(post, posts) } })
  register('get_blog_publishing_report', 'Calculate actual blog counts, upcoming schedules and recorded scheduler runs.', z.object({}), READ_SCOPE, 'read', async () => { const posts = await loadPosts(); const counts = Object.fromEntries(['draft','scheduled','published','unpublished'].map((status) => [status, posts.filter((post) => post.status === status).length])); return { total: posts.length, counts, upcoming: posts.filter((post) => post.status === 'scheduled').sort((a,b) => a.scheduledAt.localeCompare(b.scheduledAt)), recentSchedulerRuns: await loadPublishRuns(), unsupportedStatuses: ['archived', 'deleted', 'pending_approval', 'failed'] } })

  const draftFields = z.object({ title: z.string().min(1).max(180), slug: z.string().max(120).optional(), category: z.string().max(100).default(''), excerpt: z.string().max(500).default(''), content: z.string().max(50000).default(''), featuredImage: z.string().max(500).default(''), featuredImageWidth: z.number().min(0).default(0), featuredImageHeight: z.number().min(0).default(0), imageAlt: z.string().max(240).default(''), seoTitle: z.string().max(180).default(''), metaDescription: z.string().max(320).default(''), canonicalUrl: z.string().max(500).default(''), author: z.string().max(120).default('Luna Event Planners'), tags: z.array(z.string().max(60)).max(12).default([]) })
  const updateFields = z.object({ title: z.string().min(1).max(180).optional(), slug: z.string().max(120).optional(), category: z.string().max(100).optional(), excerpt: z.string().max(500).optional(), content: z.string().max(50000).optional(), featuredImage: z.string().max(500).optional(), featuredImageWidth: z.number().min(0).optional(), featuredImageHeight: z.number().min(0).optional(), imageAlt: z.string().max(240).optional(), seoTitle: z.string().max(180).optional(), metaDescription: z.string().max(320).optional(), canonicalUrl: z.string().max(500).optional(), author: z.string().max(120).optional(), tags: z.array(z.string().max(60)).max(12).optional() })
  register('create_blog_draft', 'Create a real Luna CMS draft. This tool never publishes or schedules.', draftFields, WRITE_SCOPE, 'write', async (args) => { const posts = await loadPosts(); const slug = blogSlugify(args.slug || args.title); if (posts.some((post) => post.slug === slug || post.title.toLowerCase() === args.title.toLowerCase())) throw new Error('A blog with the same title or slug already exists.'); const now = new Date(); const post = normalizeBlog({ ...args, slug, status: 'draft' }, {}, now); post.id = crypto.randomUUID(); post.createdAt = now.toISOString(); post.publishedAt = ''; post.slugHistory = []; const error = validateBlog(post, posts); if (error) throw new Error(error); await savePosts([post, ...posts]); return findPost(await loadPosts(), post.id) }, false)
  register('update_blog_post', 'Update supported content fields while preserving status and schedule. Published or scheduled records require approved=true.', z.object({ id: z.string().min(1), changes: updateFields, approved: z.boolean().default(false) }), WRITE_SCOPE, 'write', async ({ id, changes, approved }) => { const posts = await loadPosts(); const index = posts.findIndex((post) => post.id === id || post.slug === id); if (index < 0) throw new Error('Blog post not found.'); const existing = posts[index]; if (['published','scheduled'].includes(existing.status) && !approved) throw new Error('Explicit approval is required to change a published or scheduled article.'); const merged = { ...existing, ...changes, status: existing.status, scheduledAt: existing.scheduledAt, publishedAt: existing.publishedAt }; const next = normalizeBlog(merged, existing); next.id = existing.id; next.createdAt = existing.createdAt; next.publishedAt = existing.publishedAt; next.slugHistory = [...new Set([...(existing.slugHistory || []), ...(next.slug !== existing.slug ? [existing.slug] : [])])].filter((slug) => slug !== next.slug); const error = validateBlog(next, posts, existing.id); if (error) throw new Error(error); posts[index] = next; await savePosts(posts); return findPost(await loadPosts(), existing.id) }, false)
  register('schedule_blog_post', 'Schedule a blog in Asia/Kolkata. Requires explicit approved=true and actual CMS publication validation.', z.object({ id: z.string().min(1), scheduledAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/), approved: z.literal(true) }), PUBLISH_SCOPE, 'publish', async ({ id, scheduledAt }) => { const posts = await loadPosts(); const index = posts.findIndex((post) => post.id === id || post.slug === id); if (index < 0) throw new Error('Blog post not found.'); const existing = posts[index]; if (existing.status === 'published') throw new Error('Published articles cannot be scheduled.'); if (existing.status === 'scheduled' && existing.scheduledAt === scheduledAt) return { ...existing, idempotent: true }; const instant = new Date(`${scheduledAt}:00+05:30`); if (!Number.isFinite(instant.getTime()) || instant <= new Date()) throw new Error('Schedule must be a valid future Asia/Kolkata date and time.'); const next = normalizeBlog({ ...existing, status: 'scheduled', scheduledAt, scheduleTimezone: 'Asia/Kolkata' }, existing); const error = validateBlog(next, posts, existing.id); if (error) throw new Error(error); posts[index] = next; await savePosts(posts); return findPost(await loadPosts(), existing.id) }, false)
  register('publish_blog_post', 'Publish immediately only with explicit approved=true and actual CMS validation.', z.object({ id: z.string().min(1), approved: z.literal(true) }), PUBLISH_SCOPE, 'publish', async ({ id }) => { const posts = await loadPosts(); const index = posts.findIndex((post) => post.id === id || post.slug === id); if (index < 0) throw new Error('Blog post not found.'); const existing = posts[index]; if (existing.status === 'published') return { ...existing, publicUrl: `${siteOrigin}/blog/${existing.slug}`, idempotent: true }; const next = normalizeBlog({ ...existing, status: 'published', scheduledAt: '' }, existing); const error = validateBlog(next, posts, existing.id); if (error) throw new Error(error); posts[index] = next; await savePosts(posts); const verified = findPost(await loadPosts(), existing.id); return { ...verified, publicUrl: `${siteOrigin}/blog/${verified.slug}`, sitemapUrl: `${siteOrigin}/sitemap.xml` } }, false)
  register('delete_blog_post', 'Permanently delete a Luna blog. Requires approved=true and confirmation exactly equal to DELETE <blog-id>.', z.object({ id: z.string().min(1), confirmation: z.string(), approved: z.literal(true) }), PUBLISH_SCOPE, 'delete', async ({ id, confirmation }) => { const posts = await loadPosts(); const existing = findPost(posts, id); if (!existing) throw new Error('Blog post not found.'); if (confirmation !== `DELETE ${existing.id}`) throw new Error(`Deletion confirmation must exactly equal: DELETE ${existing.id}`); await savePosts(posts.filter((post) => post.id !== existing.id)); if (findPost(await loadPosts(), existing.id)) throw new Error('Deletion could not be verified.'); return { deleted: true, id: existing.id, title: existing.title, previousStatus: existing.status, impact: existing.status === 'published' ? 'The public URL and sitemap entry are removed.' : 'The non-public CMS record is removed.' } }, false, true)
  return server
}
