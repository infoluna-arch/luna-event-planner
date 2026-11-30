import assert from 'node:assert/strict'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { createLunaBlogMcpServer } from '../server/luna-blog-mcp.mjs'

let posts = []
const audits = []
const server = createLunaBlogMcpServer({
  scopes: ['luna.blog.read', 'luna.blog.write', 'luna.blog.publish'],
  clientId: 'isolated-qa-client',
  loadPosts: async () => structuredClone(posts),
  savePosts: async (value) => { posts = structuredClone(value) },
  loadPublishRuns: async () => [{ checked_at: '2026-11-30T12:00:00.000Z', status: 'success', published_count: 0, error_category: 'none' }],
  recordAudit: async (value) => { audits.push(value) },
  siteOrigin: 'https://www.lunaeventplanners.in',
})
const client = new Client({ name: 'luna-blog-mcp-qa', version: '1.0.0' })
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

const call = async (name, args = {}) => client.callTool({ name, arguments: args })
const data = (result) => result.structuredContent

try {
  const listed = await client.listTools()
  const names = listed.tools.map((tool) => tool.name)
  for (const required of ['list_blog_posts', 'get_blog_post', 'get_blog_publishing_status', 'list_scheduled_blogs', 'list_blog_categories', 'create_blog_draft', 'update_blog_post', 'audit_blog_article', 'schedule_blog_post', 'publish_blog_post', 'delete_blog_post', 'get_blog_publishing_report']) assert(names.includes(required), `Missing MCP tool: ${required}`)

  const createdResult = await call('create_blog_draft', {
    title: 'Isolated MCP QA Article',
    category: 'Planning',
    excerpt: 'An isolated record used only by the in-memory MCP test.',
    content: '## Safe test\n\nThis record never enters production.',
    featuredImage: 'https://www.lunaeventplanners.in/assets/gallery-weddings.jpg',
    imageAlt: 'Candlelit wedding decor',
    tags: ['QA'],
  })
  assert.notEqual(createdResult.isError, true)
  const created = data(createdResult)
  assert.equal(created.status, 'draft')
  assert.equal(posts.length, 1)

  const duplicate = await call('create_blog_draft', { title: created.title })
  assert.equal(duplicate.isError, true)

  const fetched = data(await call('get_blog_post', { id: created.slug }))
  assert.equal(fetched.id, created.id)
  const originalContent = fetched.content

  const updated = data(await call('update_blog_post', { id: created.id, changes: { seoTitle: 'Isolated MCP QA SEO Title' } }))
  assert.equal(updated.seoTitle, 'Isolated MCP QA SEO Title')
  assert.equal(updated.content, originalContent, 'Partial updates must preserve omitted content fields.')

  const audit = data(await call('audit_blog_article', { id: created.id }))
  assert.equal(audit.publishValidationPassed, true)
  assert.equal(audit.score, null)
  assert.equal(audit.configuredThreshold, null)

  const unapprovedSchedule = await call('schedule_blog_post', { id: created.id, scheduledAt: '2099-01-01T10:00', approved: false })
  assert.equal(unapprovedSchedule.isError, true)
  const scheduled = data(await call('schedule_blog_post', { id: created.id, scheduledAt: '2099-01-01T10:00', approved: true }))
  assert.equal(scheduled.status, 'scheduled')
  assert.equal(scheduled.scheduleTimezone, 'Asia/Kolkata')
  const scheduleAgain = data(await call('schedule_blog_post', { id: created.id, scheduledAt: '2099-01-01T10:00', approved: true }))
  assert.equal(scheduleAgain.idempotent, true)

  const unapprovedUpdate = await call('update_blog_post', { id: created.id, changes: { title: 'Blocked change' }, approved: false })
  assert.equal(unapprovedUpdate.isError, true)
  const status = data(await call('get_blog_publishing_status', { id: created.id }))
  assert.equal(status.status, 'scheduled')
  assert.equal(data(await call('list_scheduled_blogs')).items.length, 1)

  const published = data(await call('publish_blog_post', { id: created.id, approved: true }))
  assert.equal(published.status, 'published')
  assert.equal(published.publicUrl, `https://www.lunaeventplanners.in/blog/${created.slug}`)
  assert.equal(data(await call('publish_blog_post', { id: created.id, approved: true })).idempotent, true)

  assert.equal(data(await call('list_blog_posts', { status: 'published', page: 1, limit: 20 })).total, 1)
  assert.deepEqual(data(await call('list_blog_categories')).categories, ['Planning'])
  assert.equal(data(await call('get_blog_publishing_report')).counts.published, 1)

  const wrongConfirmation = await call('delete_blog_post', { id: created.id, confirmation: 'DELETE wrong-id', approved: true })
  assert.equal(wrongConfirmation.isError, true)
  const unapprovedDelete = await call('delete_blog_post', { id: created.id, confirmation: `DELETE ${created.id}`, approved: false })
  assert.equal(unapprovedDelete.isError, true)
  const deleted = data(await call('delete_blog_post', { id: created.id, confirmation: `DELETE ${created.id}`, approved: true }))
  assert.equal(deleted.deleted, true)
  assert.equal(posts.length, 0)
  assert(audits.some((entry) => entry.status === 'success'))
  assert(audits.some((entry) => entry.status === 'failed'))

  const readServer = createLunaBlogMcpServer({ scopes: ['luna.blog.read'], clientId: 'isolated-read-client', loadPosts: async () => [], savePosts: async () => { throw new Error('Read-only client must not save.') }, loadPublishRuns: async () => [], recordAudit: async () => {}, siteOrigin: 'https://www.lunaeventplanners.in' })
  const readClient = new Client({ name: 'luna-read-scope-qa', version: '1.0.0' })
  const [readClientTransport, readServerTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([readServer.connect(readServerTransport), readClient.connect(readClientTransport)])
  const readNames = (await readClient.listTools()).tools.map((tool) => tool.name)
  assert(readNames.includes('list_blog_posts'))
  assert(!readNames.includes('create_blog_draft'))
  assert(!readNames.includes('publish_blog_post'))
  await readClient.close()
  await readServer.close()

  console.log(JSON.stringify({ transport: 'MCP InMemoryTransport', discoveredTools: names.length, isolatedCrudLifecycle: true, explicitApprovalChecks: true, scopeSeparation: true, asiaKolkataScheduling: true, idempotency: true, numericSeoFabricated: false, auditEvents: audits.length, productionRecordsTouched: 0 }, null, 2))
} finally {
  await client.close()
  await server.close()
}
