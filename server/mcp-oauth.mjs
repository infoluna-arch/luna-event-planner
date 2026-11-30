import crypto from 'node:crypto'
import express from 'express'
import { MCP_SCOPES } from './luna-blog-mcp.mjs'

const ACCESS_TTL_SECONDS = 60 * 60
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60
const CODE_TTL_SECONDS = 5 * 60
const attempts = new Map()

const hash = (value) => crypto.createHash('sha256').update(String(value)).digest('hex')
const randomValue = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url')
const nowIso = () => new Date().toISOString()
const expiresIso = (seconds) => new Date(Date.now() + seconds * 1000).toISOString()
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]))
const splitScopes = (value) => [...new Set(String(value || '').split(/\s+/).filter(Boolean))]

function safeEqual(left, right) {
  const first = Buffer.from(String(left || ''))
  const second = Buffer.from(String(right || ''))
  return first.length === second.length && crypto.timingSafeEqual(first, second)
}

function validRedirectUri(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch { return false }
}

function rateAllowed(key, limit = 20, windowMs = 60_000) {
  const current = Date.now()
  const entry = attempts.get(key)
  if (!entry || entry.until <= current) {
    attempts.set(key, { count: 1, until: current + windowMs })
    return true
  }
  entry.count += 1
  return entry.count <= limit
}

function oauthError(res, status, error, description) {
  res.status(status).json({ error, error_description: description })
}

function consentPage(values, error = '') {
  const hidden = ['client_id', 'redirect_uri', 'scope', 'state', 'code_challenge'].map((key) => `<input type="hidden" name="${key}" value="${escapeHtml(values[key])}">`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorize Luna Blog Management</title><style>body{margin:0;background:#f7f7f2;color:#111;font:16px/1.5 system-ui,sans-serif}.card{width:min(520px,calc(100% - 32px));margin:8vh auto;padding:32px;box-sizing:border-box;background:#fff;border:1px solid #ddd;border-radius:18px;box-shadow:0 18px 60px #0001}h1{font-family:Georgia,serif;font-weight:500;margin:0 0 10px}.brand{color:#67c91d;font-weight:800;letter-spacing:.08em}.scopes{background:#f1f7ea;padding:14px 18px;border-radius:12px}.error{color:#a52020}label{display:block;font-weight:700;margin:20px 0 7px}input[type=password]{width:100%;padding:12px;border:1px solid #aaa;border-radius:9px;box-sizing:border-box}button{margin-top:18px;padding:12px 18px;border:0;border-radius:9px;background:#75d526;color:#102000;font-weight:800;cursor:pointer}.note{font-size:13px;color:#555}</style></head><body><main class="card"><div class="brand">LUNA EVENT PLANNERS</div><h1>Authorize blog management</h1><p><strong>${escapeHtml(values.clientName)}</strong> is requesting access to the Luna Blog CMS.</p><div class="scopes">${splitScopes(values.scope).map((scope) => `<div>${escapeHtml(scope)}</div>`).join('')}</div>${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}<form method="post" action="/oauth/authorize">${hidden}<label for="password">Luna admin password</label><input id="password" name="password" type="password" required autocomplete="current-password"><button type="submit">Authorize securely</button></form><p class="note">Only authorize a client you initiated. The password is verified once and is never shared with the MCP client.</p></main></body></html>`
}

export function createMcpOAuthRouter({ supabase, adminPassword, originFor, recordAudit }) {
  if (!supabase) throw new Error('Supabase is required for MCP OAuth.')
  const router = express.Router()
  router.use(express.urlencoded({ extended: false, limit: '32kb' }))

  const protectedResource = (req, res) => {
    const origin = originFor(req)
    res.json({ resource: `${origin}/mcp`, authorization_servers: [origin], scopes_supported: MCP_SCOPES, bearer_methods_supported: ['header'], resource_documentation: `${origin}/docs/luna-blog-mcp` })
  }
  router.get('/.well-known/oauth-protected-resource', protectedResource)
  router.get('/.well-known/oauth-protected-resource/mcp', protectedResource)
  router.get('/.well-known/oauth-authorization-server', (req, res) => {
    const origin = originFor(req)
    res.json({ issuer: origin, authorization_endpoint: `${origin}/oauth/authorize`, token_endpoint: `${origin}/oauth/token`, registration_endpoint: `${origin}/oauth/register`, scopes_supported: MCP_SCOPES, response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] })
  })

  router.post('/oauth/register', async (req, res) => {
    if (!rateAllowed(`register:${req.ip}`, 10, 60 * 60 * 1000)) return oauthError(res, 429, 'slow_down', 'Too many client registrations.')
    const redirectUris = Array.isArray(req.body.redirect_uris) ? req.body.redirect_uris.map(String) : []
    if (!redirectUris.length || redirectUris.length > 10 || redirectUris.some((uri) => !validRedirectUri(uri))) return oauthError(res, 400, 'invalid_client_metadata', 'One to ten HTTPS redirect URIs are required; localhost HTTP is allowed for development.')
    const clientId = `luna_${randomValue(18)}`
    const clientName = String(req.body.client_name || 'MCP client').trim().slice(0, 120)
    const { error } = await supabase.from('luna_mcp_clients').insert({ client_id: clientId, client_name: clientName || 'MCP client', redirect_uris: redirectUris })
    if (error) return oauthError(res, 500, 'server_error', 'Client registration could not be saved.')
    await recordAudit({ clientId, tool: 'oauth_register', action: 'auth', status: 'success', details: { redirectUriCount: redirectUris.length } })
    res.status(201).json({ client_id: clientId, client_name: clientName || 'MCP client', redirect_uris: redirectUris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] })
  })

  async function authorizationContext(values) {
    const clientId = String(values.client_id || '')
    const redirectUri = String(values.redirect_uri || '')
    const scopes = splitScopes(values.scope)
    const { data: client, error } = await supabase.from('luna_mcp_clients').select('client_id,client_name,redirect_uris').eq('client_id', clientId).maybeSingle()
    if (error || !client) throw new Error('Unknown OAuth client.')
    if (!Array.isArray(client.redirect_uris) || !client.redirect_uris.includes(redirectUri)) throw new Error('Redirect URI is not registered for this client.')
    if (!scopes.length || scopes.some((scope) => !MCP_SCOPES.includes(scope))) throw new Error('One or more requested scopes are unsupported.')
    if (!values.code_challenge || values.code_challenge_method !== 'S256') throw new Error('PKCE with the S256 method is required.')
    return { client, clientId, redirectUri, scopes }
  }

  router.get('/oauth/authorize', async (req, res) => {
    try {
      if (req.query.response_type !== 'code') throw new Error('Only the authorization code flow is supported.')
      const context = await authorizationContext(req.query)
      res.type('html').send(consentPage({ ...req.query, clientName: context.client.client_name }))
    } catch (error) { res.status(400).type('html').send(consentPage({ ...req.query, clientName: 'Unknown client' }, error.message)) }
  })

  router.post('/oauth/authorize', async (req, res) => {
    if (!rateAllowed(`authorize:${req.ip}`, 8, 15 * 60 * 1000)) return res.status(429).type('html').send(consentPage({ ...req.body, clientName: 'MCP client' }, 'Too many authorization attempts. Try again later.'))
    try {
      const values = { ...req.body, response_type: 'code', code_challenge_method: 'S256' }
      const context = await authorizationContext(values)
      if (!safeEqual(req.body.password, adminPassword)) {
        await recordAudit({ clientId: context.clientId, tool: 'oauth_authorize', action: 'auth', status: 'rejected', details: { reason: 'invalid_admin_credentials' } })
        return res.status(401).type('html').send(consentPage({ ...values, clientName: context.client.client_name }, 'The admin password is incorrect.'))
      }
      const code = randomValue(32)
      const { error } = await supabase.from('luna_mcp_auth_codes').insert({ code_hash: hash(code), client_id: context.clientId, redirect_uri: context.redirectUri, code_challenge: String(req.body.code_challenge), scope: context.scopes.join(' '), expires_at: expiresIso(CODE_TTL_SECONDS) })
      if (error) throw new Error('Authorization code could not be saved.')
      await recordAudit({ clientId: context.clientId, tool: 'oauth_authorize', action: 'auth', status: 'success', details: { scopes: context.scopes } })
      const redirect = new URL(context.redirectUri)
      redirect.searchParams.set('code', code)
      if (req.body.state) redirect.searchParams.set('state', String(req.body.state))
      res.redirect(303, redirect.toString())
    } catch (error) { res.status(400).type('html').send(consentPage({ ...req.body, clientName: 'MCP client' }, error.message)) }
  })

  async function issueTokenPair(clientId, scope, revokeRefreshHash = '') {
    const accessToken = randomValue(32)
    const refreshToken = randomValue(40)
    if (revokeRefreshHash) await supabase.from('luna_mcp_tokens').update({ revoked_at: nowIso() }).eq('token_hash', revokeRefreshHash).is('revoked_at', null)
    const { error } = await supabase.from('luna_mcp_tokens').insert([
      { token_hash: hash(accessToken), token_kind: 'access', client_id: clientId, scope, expires_at: expiresIso(ACCESS_TTL_SECONDS) },
      { token_hash: hash(refreshToken), token_kind: 'refresh', client_id: clientId, scope, expires_at: expiresIso(REFRESH_TTL_SECONDS) },
    ])
    if (error) throw new Error('OAuth tokens could not be saved.')
    return { access_token: accessToken, token_type: 'Bearer', expires_in: ACCESS_TTL_SECONDS, refresh_token: refreshToken, scope }
  }

  router.post('/oauth/token', async (req, res) => {
    if (!rateAllowed(`token:${req.ip}`, 30)) return oauthError(res, 429, 'slow_down', 'Too many token requests.')
    try {
      const grantType = String(req.body.grant_type || '')
      const clientId = String(req.body.client_id || '')
      if (grantType === 'authorization_code') {
        const codeHash = hash(req.body.code || '')
        const { data: code } = await supabase.from('luna_mcp_auth_codes').select('*').eq('code_hash', codeHash).maybeSingle()
        if (!code || code.used_at || code.client_id !== clientId || code.redirect_uri !== req.body.redirect_uri || new Date(code.expires_at) <= new Date()) return oauthError(res, 400, 'invalid_grant', 'Authorization code is invalid, expired, or already used.')
        const challenge = crypto.createHash('sha256').update(String(req.body.code_verifier || '')).digest('base64url')
        if (!safeEqual(challenge, code.code_challenge)) return oauthError(res, 400, 'invalid_grant', 'PKCE verification failed.')
        const { error: usedError } = await supabase.from('luna_mcp_auth_codes').update({ used_at: nowIso() }).eq('code_hash', codeHash).is('used_at', null)
        if (usedError) throw new Error('Authorization code could not be consumed.')
        return res.json(await issueTokenPair(clientId, code.scope))
      }
      if (grantType === 'refresh_token') {
        const refreshHash = hash(req.body.refresh_token || '')
        const { data: token } = await supabase.from('luna_mcp_tokens').select('*').eq('token_hash', refreshHash).eq('token_kind', 'refresh').maybeSingle()
        if (!token || token.client_id !== clientId || token.revoked_at || new Date(token.expires_at) <= new Date()) return oauthError(res, 400, 'invalid_grant', 'Refresh token is invalid, expired, or revoked.')
        return res.json(await issueTokenPair(clientId, token.scope, refreshHash))
      }
      oauthError(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.')
    } catch { oauthError(res, 500, 'server_error', 'The token request could not be completed.') }
  })

  return router
}

export async function verifyMcpAccessToken(supabase, authorization) {
  const tokenValue = String(authorization || '').replace(/^Bearer\s+/i, '')
  if (!tokenValue) return null
  const { data: token, error } = await supabase.from('luna_mcp_tokens').select('client_id,scope,expires_at,revoked_at').eq('token_hash', hash(tokenValue)).eq('token_kind', 'access').maybeSingle()
  if (error || !token || token.revoked_at || new Date(token.expires_at) <= new Date()) return null
  return { token: tokenValue, clientId: token.client_id, scopes: splitScopes(token.scope), expiresAt: Math.floor(new Date(token.expires_at).getTime() / 1000) }
}
