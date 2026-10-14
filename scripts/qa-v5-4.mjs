import 'dotenv/config'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, request } from 'playwright'

const baseUrl = process.env.QA_BASE_URL || 'http://127.0.0.1:5173'
const adminPassword = process.env.ADMIN_PASSWORD
if (!adminPassword) throw new Error('ADMIN_PASSWORD is required for Version 5.4 QA.')

const outputDir = new URL('../artifacts/v5-4/', import.meta.url)
await fs.mkdir(outputDir, { recursive: true })
const screenshotPath = (name) => fileURLToPath(new URL(name, outputDir))

const api = await request.newContext({ baseURL: baseUrl })
const samples = []
const serverTimings = []
for (let index = 0; index < 3; index += 1) {
  const started = performance.now()
  const response = await api.get(`/api/content?qa=${Date.now()}-${index}`, { headers: { 'cache-control': 'no-cache' } })
  samples.push(Math.round(performance.now() - started))
  serverTimings.push(response.headers()['server-timing'] || '')
  if (!response.ok()) throw new Error(`Content API returned ${response.status()}.`)
}

const anonymous = await request.newContext({ baseURL: baseUrl })
const protectedResponse = await anonymous.get('/api/admin/enquiries')
const wrongPassword = await anonymous.post('/api/admin/login', { data: { password: 'v5.4-intentionally-wrong' }, headers: { origin: baseUrl } })
const foreignOrigin = await anonymous.post('/api/admin/login', { data: { password: 'v5.4-intentionally-wrong' }, headers: { origin: 'https://example.com' } })

const browser = await chromium.launch({ channel: 'chrome' })
const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await desktop.newPage()
const consoleErrors = []
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
const navigationStarted = performance.now()
await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
await page.locator('.hero h1').waitFor({ state: 'visible', timeout: 10_000 })
const firstVisibleContentMs = Math.round(performance.now() - navigationStarted)
await page.screenshot({ path: screenshotPath('production-home-desktop.png'), fullPage: true })

const fallbackPage = await desktop.newPage()
await fallbackPage.route('**/api/content**', (route) => route.abort('failed'))
await fallbackPage.goto(baseUrl, { waitUntil: 'domcontentloaded' })
await fallbackPage.locator('.hero h1').waitFor({ state: 'visible', timeout: 3_000 })
const fallbackVisible = await fallbackPage.locator('.hero h1').isVisible()
const fallbackStuck = await fallbackPage.getByText('Preparing your experience…').isVisible().catch(() => false)

const adminPage = await desktop.newPage()
await adminPage.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' })
await adminPage.locator('input[type="password"]').fill(adminPassword)
await adminPage.getByRole('button', { name: 'Open dashboard' }).click()
await adminPage.getByRole('button', { name: 'Enquiries', exact: true }).waitFor({ state: 'visible', timeout: 15_000 })
await adminPage.screenshot({ path: screenshotPath('production-admin.png'), fullPage: true })
const adminLoginSucceeded = await adminPage.getByRole('button', { name: 'Enquiries', exact: true }).isVisible()

const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true })
const mobilePage = await mobile.newPage()
const mobileErrors = []
mobilePage.on('console', (message) => { if (message.type() === 'error') mobileErrors.push(message.text()) })
await mobilePage.goto(baseUrl, { waitUntil: 'networkidle' })
await mobilePage.screenshot({ path: screenshotPath('production-home-mobile.png'), fullPage: true })
const mobileOverflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

await browser.close()
await api.dispose()
await anonymous.dispose()

if (protectedResponse.status() !== 401) throw new Error(`Protected endpoint returned ${protectedResponse.status()} instead of 401.`)
if (wrongPassword.status() !== 401) throw new Error(`Incorrect password returned ${wrongPassword.status()} instead of 401.`)
if (foreignOrigin.status() !== 403) throw new Error(`Foreign origin returned ${foreignOrigin.status()} instead of 403.`)
if (!fallbackVisible || fallbackStuck) throw new Error('Public fallback did not render correctly when the content API failed.')
if (!adminLoginSucceeded) throw new Error('Production admin login did not reach the dashboard.')
if (consoleErrors.length || mobileErrors.length) throw new Error(`Browser console errors: ${[...consoleErrors, ...mobileErrors].join(' | ')}`)
if (mobileOverflow) throw new Error('Mobile page has horizontal overflow.')

console.log(JSON.stringify({
  baseUrl,
  firstVisibleContentMs,
  contentApiMs: samples,
  serverTimings,
  fallbackVisible,
  fallbackStuck,
  adminLoginSucceeded,
  wrongPasswordRejected: true,
  protectedEndpointRejected: true,
  foreignOriginRejected: true,
  desktopConsoleErrors: consoleErrors.length,
  mobileConsoleErrors: mobileErrors.length,
  mobileOverflow,
  screenshots: 'artifacts/v5-4',
}, null, 2))
