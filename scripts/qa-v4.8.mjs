import 'dotenv/config'
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
const apiBase = process.env.QA_API_URL || 'http://localhost:8787'
const password = process.env.ADMIN_PASSWORD
const contentPath = new URL('../data/content.json', import.meta.url)
const rawContent = await readFile(contentPath)
const expected = {
  evergreen: ['light-sweep', 'lime-geometric'], diwali: ['gold-sparks', 'golden-sparks'], ramadan: ['crescent', 'crescent-stars'],
  pongal: ['kolam', 'kolam-spark'], holi: ['color-cloud', 'color-powder'], onam: ['petal-mandala', 'floral-petals'],
  'tamil-new-year': ['sunrise', 'floral-glow'], christmas: ['snowfall', 'snow-starlight'], valentines: ['rose-petals', 'hearts-petals'],
  'wedding-season': ['rings', 'golden-rings'], 'friendship-day': ['connected-ribbons', 'friendship-confetti'],
  'republic-day': ['tricolor-ribbon', 'tricolor-light'], 'independence-day': ['tricolor-light', 'tricolor-ribbon'], anniversary: ['lime-confetti', 'luna-celebration'],
}
const report = {}
const errors = []
let restartServer
if (!password) throw new Error('ADMIN_PASSWORD is required for V4.8 QA.')
await mkdir('artifacts/v4.8', { recursive: true })

const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
const page = await context.newPage()
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
page.on('requestfailed', (request) => errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText})`))

const pageJson = (url, options) => page.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })
const save = (content) => pageJson('/api/admin/content', { method: 'PUT', body: JSON.stringify(content) })
const preview = async (id, token) => page.goto(`${base}/?themePreview=${id}&animation=${token}`, { waitUntil: 'networkidle' })
const waitForServer = async (url, attempts = 40) => {
  for (let index = 0; index < attempts; index += 1) {
    try { const response = await fetch(url); if (response.ok) return response.json() } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`Server did not become ready: ${url}`)
}
const cursorActivates = async () => {
  await page.mouse.move(280, 180); await page.mouse.move(420, 230, { steps: 5 }); await page.mouse.click(430, 240); await page.waitForTimeout(55)
  return page.locator('.festival-cursor-effect').evaluate((layer) => {
    const tile = layer.querySelector('.shooting-star-tile')
    return tile?.getAttribute('data-active') === 'true' && Number.parseFloat(getComputedStyle(tile).opacity) > 0
  }).catch(() => false)
}

try {
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: 'Open dashboard' }).click()
  await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  await page.getByRole('button', { name: 'Festival Themes', exact: true }).click()
  await page.getByRole('heading', { name: 'Festival effects' }).waitFor()
  report.adminControls = await page.getByRole('switch', { name: 'Festival Cursor Effects' }).count() === 1
    && await page.getByRole('switch', { name: 'Festival Entrance Animations' }).count() === 1
    && await page.getByLabel('Cursor effect design').count() === 1
    && await page.getByRole('switch', { name: /cursor effect$/i }).count() >= 1
  report.adminNoOverflow = await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await page.screenshot({ path: 'artifacts/v4.8/after-admin-controls.png', fullPage: false })
  await page.locator('.theme-effects-section').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'artifacts/v4.8/after-admin-theme-effects.png', fullPage: false })

  const original = (await pageJson('/api/content')).data
  const checks = []
  for (const [id, [entrance, cursor]] of Object.entries(expected)) {
    await preview(id, `v48-${id}-${Date.now()}`)
    const renderedTheme = await page.locator('.themed-site').getAttribute('data-theme')
    const renderedEntrance = await page.locator('.festival-entrance').getAttribute('data-entrance-effect').catch(() => null)
    const renderedCursor = await page.locator('.festival-cursor-effect').getAttribute('data-cursor-effect').catch(() => null)
    checks.push({ id, entrance: renderedEntrance, cursor: renderedCursor, passed: renderedTheme === id && renderedEntrance === entrance && renderedCursor === cursor })
  }
  report.everyThemeMapping = checks.every((item) => item.passed)
  report.themeChecks = checks

  await preview('holi', `visual-holi-${Date.now()}`)
  report.shootingStarRenders = await cursorActivates()
  report.cursorDoesNotBlock = await page.locator('.festival-cursor-effect').evaluate((layer) => getComputedStyle(layer).pointerEvents === 'none')
    && await page.evaluate(() => getComputedStyle(document.body).cursor !== 'none')
  await page.screenshot({ path: 'artifacts/v4.8/after-holi-cursor.png', fullPage: false })
  const heroBefore = await page.locator('.hero').boundingBox()
  await page.waitForTimeout(2000)
  const heroAfter = await page.locator('.hero').boundingBox()
  report.entranceCompletesWithoutLayoutShift = await page.locator('.festival-entrance').count() === 0 && heroBefore?.height === heroAfter?.height && heroBefore?.y === heroAfter?.y
  await page.getByRole('button', { name: 'Plan Your Event' }).first().click()
  report.buttonsAndFormsWork = await page.getByRole('dialog').count() === 1 && await page.getByLabel('Full name').isEditable()
  await page.getByRole('button', { name: 'Close enquiry form' }).click()
  await page.evaluate(() => { window.scrollTo({ top: 500, behavior: 'instant' }); const node = document.querySelector('.about-content p'); if (node?.firstChild) { const range = document.createRange(); range.selectNodeContents(node); const selection = getSelection(); selection?.removeAllRanges(); selection?.addRange(range) } })
  await page.waitForTimeout(100)
  report.scrollAndSelectionWork = await page.evaluate(() => window.scrollY > 0 && Boolean(getSelection()?.toString().trim()))

  const globalCursorOff = structuredClone(original)
  globalCursorOff.themeSettings = { ...globalCursorOff.themeSettings, cursorEffectsEnabled: false, entranceAnimationsEnabled: true }
  await save(globalCursorOff); await preview('diwali', `global-cursor-off-${Date.now()}`)
  report.globalCursorIndependent = await page.locator('.festival-cursor-effect').count() === 0 && await page.locator('.festival-entrance').count() === 1

  const globalEntranceOff = structuredClone(original)
  globalEntranceOff.themeSettings = { ...globalEntranceOff.themeSettings, cursorEffectsEnabled: true, entranceAnimationsEnabled: false }
  await save(globalEntranceOff); await preview('diwali', `global-entrance-off-${Date.now()}`)
  report.globalEntranceIndependent = await page.locator('.festival-cursor-effect').count() === 1 && await page.locator('.festival-entrance').count() === 0

  const themeCursorOff = structuredClone(original)
  themeCursorOff.themes = themeCursorOff.themes.map((theme) => theme.id === 'holi' ? { ...theme, cursorEffectEnabled: false, entranceAnimationEnabled: true } : theme)
  await save(themeCursorOff); await preview('holi', `theme-cursor-off-${Date.now()}`)
  report.perThemeCursorOverride = await page.locator('.festival-cursor-effect').count() === 0 && await page.locator('.festival-entrance').count() === 1

  const themeEntranceOff = structuredClone(original)
  themeEntranceOff.themes = themeEntranceOff.themes.map((theme) => theme.id === 'holi' ? { ...theme, cursorEffectEnabled: true, entranceAnimationEnabled: false } : theme)
  await save(themeEntranceOff); await preview('holi', `theme-entrance-off-${Date.now()}`)
  report.perThemeEntranceOverride = await page.locator('.festival-cursor-effect').count() === 1 && await page.locator('.festival-entrance').count() === 0

  const persisted = structuredClone(original)
  persisted.themeSettings = { ...persisted.themeSettings, cursorEffectsEnabled: false, entranceAnimationsEnabled: true }
  await save(persisted)
  restartServer = spawn(process.execPath, ['server/index.mjs'], { cwd: process.cwd(), env: { ...process.env, API_PORT: '8791' }, stdio: 'ignore' })
  const restarted = await waitForServer('http://localhost:8791/api/content')
  report.settingsSurviveRestart = restarted.themeSettings.cursorEffectsEnabled === false && restarted.themeSettings.entranceAnimationsEnabled === true
  restartServer.kill()
  restartServer = undefined
  await save(original)

  const cookies = await context.cookies()
  const tabletContext = await browser.newContext({ viewport: { width: 820, height: 1180 } })
  await tabletContext.addCookies(cookies)
  const tablet = await tabletContext.newPage()
  await tablet.goto(`${base}/?themePreview=diwali&animation=tablet-${Date.now()}`, { waitUntil: 'networkidle' })
  report.tabletNoOverflow = await tablet.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await tablet.mouse.move(390, 240); await tablet.mouse.click(410, 250); await tablet.waitForTimeout(60)
  await tablet.screenshot({ path: 'artifacts/v4.8/after-diwali-tablet.png', fullPage: false })
  await tabletContext.close()

  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await touchContext.addCookies(cookies)
  const touch = await touchContext.newPage()
  await touch.goto(`${base}/?themePreview=wedding-season&animation=touch-${Date.now()}`, { waitUntil: 'networkidle' })
  report.touchCursorDisabled = await touch.locator('.festival-cursor-effect').count() === 0
  report.mobileEntranceAvailable = await touch.locator('.festival-entrance').count() === 1
  report.mobileNoOverflow = await touch.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await touch.screenshot({ path: 'artifacts/v4.8/after-wedding-mobile.png', fullPage: false })
  await touchContext.close()

  const reducedContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  await reducedContext.addCookies(cookies)
  const reduced = await reducedContext.newPage()
  await reduced.goto(`${base}/?themePreview=christmas&animation=reduced-${Date.now()}`, { waitUntil: 'networkidle' })
  report.reducedMotionDisablesDecorativeMotion = await reduced.locator('.festival-cursor-effect').count() === 0 && await reduced.locator('.festival-entrance').count() === 0
  await reducedContext.close()

  report.noBrowserErrors = errors.length === 0
  report.errors = errors
  const required = Object.entries(report).filter(([key, value]) => typeof value === 'boolean' && !value).map(([key]) => key)
  report.passed = required.length === 0
  report.failedChecks = required
  await writeFile('artifacts/v4.8/report.json', `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
  if (!report.passed) process.exitCode = 1
} finally {
  restartServer?.kill()
  await writeFile(contentPath, rawContent)
  await browser.close()
}
