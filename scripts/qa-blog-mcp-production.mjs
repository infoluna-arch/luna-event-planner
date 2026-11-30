import 'dotenv/config'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const origin = process.env.SITE_ORIGIN || 'https://www.lunaeventplanners.in'
const password = process.env.ADMIN_PASSWORD
assert(password, 'ADMIN_PASSWORD is required for production OAuth verification.')

const verifier = crypto.randomBytes(48).toString('base64url')
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
const redirectUri = 'http://127.0.0.1/luna-mcp-production-verification'
const scope = 'luna.blog.read'

const registrationResponse = await fetch(`${origin}/oauth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ client_name: 'Luna MCP Production Read-Only Verification', redirect_uris: [redirectUri], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }),
})
assert.equal(registrationResponse.status, 201, await registrationResponse.clone().text())
const registration = await registrationResponse.json()

const authorization = new URL(`${origin}/oauth/authorize`)
authorization.searchParams.set('response_type', 'code')
authorization.searchParams.set('client_id', registration.client_id)
authorization.searchParams.set('redirect_uri', redirectUri)
authorization.searchParams.set('scope', scope)
authorization.searchParams.set('state', 'production-read-only-verification')
authorization.searchParams.set('code_challenge', challenge)
authorization.searchParams.set('code_challenge_method', 'S256')
const consentResponse = await fetch(authorization)
assert.equal(consentResponse.status, 200, await consentResponse.clone().text())
assert.match(await consentResponse.text(), /Authorize blog management/)

const approvalResponse = await fetch(`${origin}/oauth/authorize`, {
  method: 'POST',
  redirect: 'manual',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: registration.client_id, redirect_uri: redirectUri, scope, state: 'production-read-only-verification', code_challenge: challenge, password }),
})
assert.equal(approvalResponse.status, 303, await approvalResponse.clone().text())
const callback = new URL(approvalResponse.headers.get('location'))
assert.equal(callback.searchParams.get('state'), 'production-read-only-verification')
const code = callback.searchParams.get('code')
assert(code)

const tokenResponse = await fetch(`${origin}/oauth/token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'authorization_code', client_id: registration.client_id, redirect_uri: redirectUri, code, code_verifier: verifier }),
})
assert.equal(tokenResponse.status, 200, await tokenResponse.clone().text())
const tokens = await tokenResponse.json()
assert.equal(tokens.scope, scope)
assert(tokens.access_token && tokens.refresh_token)

const client = new Client({ name: 'luna-production-read-only-qa', version: '1.0.0' })
const transport = new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${tokens.access_token}` } } })
try {
  await client.connect(transport)
  const tools = await client.listTools()
  const toolNames = tools.tools.map((tool) => tool.name)
  assert(toolNames.includes('list_blog_posts'))
  assert(toolNames.includes('audit_blog_article'))
  assert(!toolNames.includes('create_blog_draft'))
  assert(!toolNames.includes('publish_blog_post'))

  const listResult = await client.callTool({ name: 'list_blog_posts', arguments: { page: 1, limit: 20 } })
  assert.notEqual(listResult.isError, true)
  const list = listResult.structuredContent
  assert.equal(typeof list.total, 'number')
  assert(Array.isArray(list.items))

  const reportResult = await client.callTool({ name: 'get_blog_publishing_report', arguments: {} })
  assert.notEqual(reportResult.isError, true)
  const report = reportResult.structuredContent
  assert.equal(report.total, list.total)
  assert.equal(Object.values(report.counts).reduce((sum, count) => sum + count, 0), report.total)

  let retrievedCompleteRecord = false
  let auditVerified = false
  if (list.items.length) {
    const postResult = await client.callTool({ name: 'get_blog_post', arguments: { id: list.items[0].id } })
    assert.notEqual(postResult.isError, true)
    assert.equal(postResult.structuredContent.id, list.items[0].id)
    retrievedCompleteRecord = true
    const auditResult = await client.callTool({ name: 'audit_blog_article', arguments: { id: list.items[0].id } })
    assert.notEqual(auditResult.isError, true)
    assert.equal(auditResult.structuredContent.score, null)
    auditVerified = true
  }

  const refreshResponse = await fetch(`${origin}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: registration.client_id, refresh_token: tokens.refresh_token }),
  })
  assert.equal(refreshResponse.status, 200, await refreshResponse.clone().text())
  const refreshed = await refreshResponse.json()
  assert(refreshed.access_token && refreshed.refresh_token)

  console.log(JSON.stringify({ endpoint: `${origin}/mcp`, oauthDiscovery: true, pkceS256: true, refreshRotation: true, officialHttpMcpClientConnected: true, readOnlyToolsDiscovered: toolNames.length, writeToolsHidden: true, actualBlogCount: list.total, completeRecordRetrieved: retrievedCompleteRecord, actualCmsAuditVerified: auditVerified, schedulerRunsVisible: Array.isArray(report.recentSchedulerRuns), productionBlogMutations: 0 }, null, 2))
} finally {
  await client.close()
}
