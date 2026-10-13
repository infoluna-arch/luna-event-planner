import 'dotenv/config'
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
const apiBase = process.env.QA_API_URL || 'http://localhost:8787'
const password = process.env.ADMIN_PASSWORD
const contentPath = new URL('../data/content.json', import.meta.url)
const expectedIds = ['evergreen', 'diwali', 'ramadan', 'pongal', 'holi', 'onam', 'tamil-new-year', 'christmas', 'valentines', 'wedding-season', 'friendship-day', 'republic-day', 'independence-day', 'anniversary']
const rawContent = await readFile(contentPath)
const report = {}
const errors = []
let restartServer

if (!password) throw new Error('ADMIN_PASSWORD is required for V4 QA.')
await mkdir('artifacts/v4', { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))

const pageJson = (url, options) => page.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })
const save = (content) => pageJson('/api/admin/content', { method: 'PUT', body: JSON.stringify(content) })
const utcInput = (date) => date.toISOString().slice(0, 16)

async function waitForServer(url, attempts = 30) {
  for (let index = 0; index < attempts; index += 1) {
    try { const response = await fetch(url); if (response.ok) return response.json() } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`Server did not become ready: ${url}`)
}

try {
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: 'Open dashboard' }).click()
  await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  await page.getByRole('button', { name: 'Festival Themes', exact: true }).click()
  await page.locator('.theme-list button').filter({ hasText: 'Evergreen Luxury' }).click()
  await page.locator('.theme-editor').getByRole('heading', { name: 'Evergreen Luxury', exact: true }).waitFor()
  report.adminThemeManagerVisible = await page.locator('.theme-list button').count() === expectedIds.length
  report.adminNoOverflow = await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await page.screenshot({ path: 'artifacts/v4/theme-manager.png', fullPage: false })
  report.adminProtected = (await browser.newContext().then(async (guest) => { const response = await guest.request.get(`${apiBase}/api/admin/enquiries`); await guest.close(); return response.status() === 401 }))

  const original = (await pageJson('/api/content')).data
  report.themeIdsComplete = expectedIds.every((id) => original.themes.some((theme) => theme.id === id))
  report.distinctThemeImages = new Set(original.themes.filter((theme) => theme.id !== 'evergreen').map((theme) => theme.heroImage)).size === 13
  report.distinctAnimations = new Set(original.themes.filter((theme) => theme.id !== 'evergreen').map((theme) => theme.entranceType)).size === 13
  report.existingSectionsPreserved = ['services', 'about', 'gallery', 'testimonials', 'contact'].every((id) => original.sections.some((section) => section.id === id))

  for (const id of expectedIds) {
    await page.goto(`${base}/?themePreview=${id}&animation=qa-${id}`, { waitUntil: 'networkidle' })
    await page.locator('.hero').waitFor()
    if (await page.locator('.themed-site').getAttribute('data-theme') !== id) throw new Error(`Preview failed for ${id}`)
    const heroPath = original.themes.find((theme) => theme.id === id).heroImage
    const asset = await page.request.get(`${base}${heroPath}`)
    if (!asset.ok()) throw new Error(`Theme asset failed for ${id}: ${asset.status()}`)
  }
  report.allThemePreviewsLoad = true

  await page.goto(`${base}/?themePreview=diwali&animation=entrance-check`, { waitUntil: 'networkidle' })
  report.diwaliEntranceStarts = await page.locator('.entrance-gold-sparks').count() === 1
  await page.waitForTimeout(450)
  await page.screenshot({ path: 'artifacts/v4/diwali-entrance.png', fullPage: false })
  await page.waitForTimeout(2200)
  report.entranceCompletes = await page.locator('.festival-entrance').count() === 0
  report.pageUsableAfterEntrance = await page.getByRole('button', { name: 'Plan Your Event' }).first().isEnabled()
  report.testimonialsUnchanged = await page.locator('#testimonials .testimonial-layout').count() === 1 && await page.locator('#testimonials .festival-entrance').count() === 0
  await page.screenshot({ path: 'artifacts/v4/diwali-desktop.png', fullPage: true })

  for (const id of ['ramadan', 'holi', 'christmas', 'republic-day']) {
    await page.goto(`${base}/?themePreview=${id}&animation=shot-${id}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(2300)
    await page.screenshot({ path: `artifacts/v4/${id}-desktop.png`, fullPage: id === 'holi' })
  }

  const cookies = await context.cookies()
  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await mobileContext.addCookies(cookies)
  const mobile = await mobileContext.newPage()
  await mobile.goto(`${base}/?themePreview=wedding-season&animation=mobile`, { waitUntil: 'networkidle' })
  await mobile.waitForTimeout(2300)
  report.mobileNoOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await mobile.screenshot({ path: 'artifacts/v4/wedding-season-mobile.png', fullPage: true })
  await mobileContext.close()

  const reducedContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  await reducedContext.addCookies(cookies)
  const reduced = await reducedContext.newPage()
  await reduced.goto(`${base}/?themePreview=holi&animation=reduced`, { waitUntil: 'networkidle' })
  report.reducedMotionRespected = await reduced.locator('.festival-entrance').count() === 0
  await reducedContext.close()

  const guestContext = await browser.newContext()
  const guest = await guestContext.newPage()
  await guest.goto(`${base}/?themePreview=holi`, { waitUntil: 'networkidle' })
  report.previewIsPrivate = await guest.locator('.themed-site').getAttribute('data-theme') === original.activeTheme.id && await guest.locator('.theme-preview-bar').count() === 0
  await guestContext.close()

  const manual = structuredClone(original)
  manual.themes = manual.themes.map((theme) => theme.id === 'diwali' ? { ...theme, published: true, disabled: false } : theme)
  manual.themeSettings = { ...manual.themeSettings, automaticEnabled: true, manualThemeId: 'diwali', manualOverrideUntil: '' }
  await save(manual)
  report.manualActivation = (await (await fetch(`${apiBase}/api/content`)).json()).activeTheme.id === 'diwali'

  const now = new Date()
  const scheduled = structuredClone(original)
  scheduled.themes = scheduled.themes.map((theme) => {
    if (theme.id === 'diwali') return { ...theme, published: true, disabled: false, annualRecurring: false, timezone: 'UTC', startAt: utcInput(new Date(now.getTime() - 3_600_000)), endAt: utcInput(new Date(now.getTime() + 3_600_000)), priority: 80 }
    if (theme.id === 'christmas') return { ...theme, published: true, disabled: false, annualRecurring: false, timezone: 'UTC', startAt: utcInput(new Date(now.getTime() - 3_600_000)), endAt: utcInput(new Date(now.getTime() + 3_600_000)), priority: 99 }
    return { ...theme, published: theme.id === 'evergreen', disabled: false }
  })
  scheduled.themeSettings = { ...scheduled.themeSettings, automaticEnabled: true, manualThemeId: '', manualOverrideUntil: '' }
  await save(scheduled)
  const overlap = await (await fetch(`${apiBase}/api/content`)).json()
  report.priorityConflictWinner = overlap.activeTheme.id === 'christmas'
  report.conflictReported = overlap.themeRuntime.conflicts.some((entry) => /Diwali|Christmas/.test(`${entry.first} ${entry.second}`))

  const expired = structuredClone(scheduled)
  expired.themes = expired.themes.map((theme) => ['diwali', 'christmas'].includes(theme.id) ? { ...theme, startAt: utcInput(new Date(now.getTime() - 7_200_000)), endAt: utcInput(new Date(now.getTime() - 3_600_000)) } : theme)
  await save(expired)
  report.expiredFallsBack = (await (await fetch(`${apiBase}/api/content`)).json()).activeTheme.id === 'evergreen'

  restartServer = spawn(process.execPath, ['server/index.mjs'], { cwd: process.cwd(), env: { ...process.env, API_PORT: '8790' }, stdio: 'ignore' })
  const restarted = await waitForServer('http://localhost:8790/api/content')
  report.persistsAcrossRestart = restarted.themes.length === expectedIds.length && restarted.themeSettings.automaticEnabled === true
} catch (error) {
  report.fatal = error instanceof Error ? error.message : String(error)
} finally {
  if (restartServer) restartServer.kill()
  await writeFile(contentPath, rawContent)
  report.consoleErrors = errors
  report.passed = !report.fatal && Object.entries(report).filter(([key]) => key !== 'consoleErrors').every(([, value]) => value === true) && errors.length === 0
  console.log(JSON.stringify(report, null, 2))
  await browser.close()
}
