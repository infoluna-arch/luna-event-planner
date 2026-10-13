import 'dotenv/config'
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const devBase = process.env.QA_BASE_URL || 'http://localhost:5173'
const productionBase = 'http://localhost:8792'
const password = process.env.ADMIN_PASSWORD
const contentPath = new URL('../data/content.json', import.meta.url)
const rawContent = await readFile(contentPath)
const report = { developmentRefreshes: {}, productionRefreshes: [], cursorThemes: [] }
const errors = []
let productionServer
if (!password) throw new Error('ADMIN_PASSWORD is required for V4.9 QA.')
await mkdir('artifacts/v4.9', { recursive: true })

const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const adminContext = await browser.newContext({ viewport: { width: 1440, height: 960 } })
const adminPage = await adminContext.newPage()
adminPage.on('pageerror', (error) => errors.push(error.message))
adminPage.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
adminPage.on('requestfailed', (request) => errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText})`))

const pageJson = (url, options) => adminPage.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })
const save = (content) => pageJson('/api/admin/content', { method: 'PUT', body: JSON.stringify(content) })
const waitForServer = async (url, attempts = 40) => {
  for (let index = 0; index < attempts; index += 1) {
    try { const response = await fetch(url); if (response.ok) return response.json() } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`Server did not become ready: ${url}`)
}
const activeContent = (source, id) => ({
  ...structuredClone(source),
  themes: source.themes.map((theme) => ({ ...theme, published: theme.id === id || theme.published, disabled: false, entranceAnimationEnabled: true, cursorEffectEnabled: true })),
  themeSettings: { ...source.themeSettings, manualThemeId: id, manualOverrideUntil: '', entranceAnimationsEnabled: true, cursorEffectsEnabled: true },
})

async function refreshSeries(base, id, expectedEntrance, count, screenshotPrefix) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  const checks = []
  for (let refresh = 1; refresh <= count; refresh += 1) {
    if (refresh === 1) await page.goto(base, { waitUntil: 'domcontentloaded' })
    else await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.themed-site').waitFor({ state: 'attached', timeout: 5000 })
    const entrance = page.locator('.festival-entrance')
    try { await entrance.waitFor({ state: 'attached', timeout: 2200 }) } catch {
      checks.push({ refresh, expectedEntrance, theme: await page.locator('.themed-site').getAttribute('data-theme'), effect: null, lifecycle: null, playState: null, currentTime: 0, completed: false, interactive: await page.getByRole('button', { name: 'Plan Your Event' }).first().isEnabled(), sessionKeys: await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('luna-theme-entry:'))) })
      continue
    }
    const initial = await entrance.evaluate((element) => {
      const animation = element.getAnimations().find((item) => item instanceof CSSAnimation && item.animationName === 'entranceFade')
      return { effect: element.getAttribute('data-entrance-effect'), lifecycle: element.getAttribute('data-entrance-lifecycle'), playState: animation?.playState || null, currentTime: Number(animation?.currentTime || 0) }
    })
    if (refresh === count) await page.screenshot({ path: `artifacts/v4.9/${screenshotPrefix}-${id}.png`, fullPage: false })
    await entrance.waitFor({ state: 'detached', timeout: 3500 })
    checks.push({ refresh, expectedEntrance, theme: await page.locator('.themed-site').getAttribute('data-theme'), ...initial, completed: await entrance.count() === 0, interactive: await page.getByRole('button', { name: 'Plan Your Event' }).first().isEnabled(), sessionKeys: await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('luna-theme-entry:'))) })
  }
  await context.close()
  return checks
}

try {
  await adminPage.goto(`${devBase}/admin`, { waitUntil: 'networkidle' })
  await adminPage.locator('input[type="password"]').fill(password)
  await adminPage.getByRole('button', { name: 'Open dashboard' }).click()
  await adminPage.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  const original = (await pageJson('/api/content')).data
  const cookies = await adminContext.cookies()

  for (const id of ['wedding-season', 'diwali', 'holi']) {
    const theme = original.themes.find((item) => item.id === id)
    await save(activeContent(original, id))
    const checks = await refreshSeries(devBase, id, theme.entranceType, 4, 'after-dev-refresh')
    report.developmentRefreshes[id] = checks
  }
  report.repeatedDevelopmentRefreshes = Object.values(report.developmentRefreshes).flat().every((check) => check.theme && check.effect === check.expectedEntrance && check.playState === 'running' && check.completed && check.interactive)
  report.noPersistentEntranceFlag = Object.values(report.developmentRefreshes).flat().every((check) => check.sessionKeys.length === 0)

  await save(activeContent(original, original.activeTheme.id))
  const previewPage = await adminContext.newPage()
  for (const theme of original.themes) {
    await previewPage.goto(`${devBase}/?themePreview=${theme.id}&animation=v49-${theme.id}-${Date.now()}`, { waitUntil: 'networkidle' })
    const layer = previewPage.locator('.festival-cursor-effect')
    const expectedCursor = theme.cursorEffect || 'theme-sparkle'
    const rendered = await layer.getAttribute('data-cursor-effect').catch(() => null)
    await previewPage.mouse.move(260, 160); await previewPage.mouse.move(430, 245, { steps: 4 }); await previewPage.waitForTimeout(35)
    const visual = await layer.evaluate((element) => {
      const tile = element.querySelector('.shooting-star-tile')
      const tail = element.querySelector('.shooting-star-tail')
      const head = element.querySelector('.shooting-star-head')
      const tileStyle = getComputedStyle(tile); const tailStyle = getComputedStyle(tail)
      return { active: tile?.getAttribute('data-active') === 'true', opacity: Number.parseFloat(tileStyle.opacity), tileWidth: Number.parseFloat(tileStyle.width), tileHeight: Number.parseFloat(tileStyle.height), tailWidth: Number.parseFloat(tailStyle.width), tailHeight: Number.parseFloat(tailStyle.height), head: Boolean(head), primary: getComputedStyle(element).getPropertyValue('--cursor-primary').trim(), secondary: getComputedStyle(element).getPropertyValue('--cursor-secondary').trim(), pointerEvents: getComputedStyle(element).pointerEvents }
    })
    await previewPage.mouse.click(430, 245)
    const clickAnimation = await previewPage.locator('.shooting-star-click').evaluate((element) => element.getAnimations().length > 0)
    report.cursorThemes.push({ id: theme.id, expected: expectedCursor, rendered, ...visual, clickAnimation, canvasCount: await previewPage.locator('canvas.festival-cursor-canvas').count() })
    if (theme.id === 'holi' || theme.id === 'diwali') {
      await previewPage.mouse.move(340, 210); await previewPage.mouse.move(520, 290, { steps: 3 })
      await previewPage.screenshot({ path: `artifacts/v4.9/after-shooting-star-${theme.id}.png`, fullPage: false })
    }
  }
  report.allThemesUseCompactShootingStar = report.cursorThemes.every((check) => check.rendered === check.expected && check.active && check.opacity > 0 && check.tileWidth <= 48 && check.tileHeight <= 24 && check.tailWidth <= 34 && check.tailHeight <= 8 && check.head && check.clickAnimation && check.canvasCount === 0)
  report.themeColorsAdapt = new Set(report.cursorThemes.map((check) => `${check.primary}:${check.secondary}`)).size >= 12
  report.cursorNeverIntercepts = report.cursorThemes.every((check) => check.pointerEvents === 'none') && await previewPage.evaluate(() => getComputedStyle(document.body).cursor !== 'none')

  await previewPage.getByRole('button', { name: 'Plan Your Event' }).first().click()
  report.formsRemainUsable = await previewPage.getByRole('dialog').count() === 1 && await previewPage.getByLabel('Full name').isEditable()
  await previewPage.getByRole('button', { name: 'Close enquiry form' }).click()
  await previewPage.evaluate(() => { window.scrollTo({ top: 520, behavior: 'instant' }); const node = document.querySelector('.about-content p'); if (node) { const range = document.createRange(); range.selectNodeContents(node); const selection = getSelection(); selection?.removeAllRanges(); selection?.addRange(range) } })
  report.scrollAndSelectionRemainUsable = await previewPage.evaluate(() => window.scrollY > 0 && Boolean(getSelection()?.toString().trim()))

  const globalOff = activeContent(original, 'diwali'); globalOff.themeSettings.entranceAnimationsEnabled = false
  await save(globalOff); await previewPage.goto(devBase, { waitUntil: 'networkidle' })
  report.globalEntranceControlPreserved = await previewPage.locator('.festival-entrance').count() === 0 && await previewPage.locator('.festival-cursor-effect').count() === 1
  const themeOff = activeContent(original, 'diwali'); themeOff.themes = themeOff.themes.map((theme) => theme.id === 'diwali' ? { ...theme, entranceAnimationEnabled: false } : theme)
  await save(themeOff); await previewPage.reload({ waitUntil: 'networkidle' })
  report.perThemeEntranceControlPreserved = await previewPage.locator('.festival-entrance').count() === 0 && await previewPage.locator('.festival-cursor-effect').count() === 1
  await previewPage.close()

  await save(activeContent(original, 'diwali'))
  const reducedContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); await reducedContext.addCookies(cookies)
  const reduced = await reducedContext.newPage(); await reduced.goto(`${devBase}/?themePreview=diwali&animation=reduced`, { waitUntil: 'networkidle' })
  report.reducedMotionFallback = await reduced.locator('.festival-entrance, .festival-cursor-effect').count() === 0; await reducedContext.close()
  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await touchContext.addCookies(cookies)
  const touch = await touchContext.newPage(); await touch.goto(`${devBase}/?themePreview=diwali&animation=touch`, { waitUntil: 'networkidle' })
  report.touchCursorDisabled = await touch.locator('.festival-cursor-effect').count() === 0 && await touch.locator('.festival-entrance').count() === 1
  report.mobileNoOverflow = await touch.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth); await touchContext.close()

  await save(activeContent(original, 'diwali'))
  productionServer = spawn(process.execPath, ['server/index.mjs'], { cwd: process.cwd(), env: { ...process.env, API_PORT: '8792' }, stdio: 'ignore' })
  await waitForServer(`${productionBase}/api/content`)
  report.productionRefreshes = await refreshSeries(productionBase, 'diwali', 'gold-sparks', 4, 'after-production-refresh')
  report.repeatedProductionRefreshes = report.productionRefreshes.every((check) => check.theme === 'diwali' && check.effect === 'gold-sparks' && check.playState === 'running' && check.completed && check.interactive)
  productionServer.kill(); productionServer = undefined

  report.noBrowserErrors = errors.length === 0
  report.errors = errors
  const failed = Object.entries(report).filter(([, value]) => typeof value === 'boolean' && !value).map(([key]) => key)
  report.passed = failed.length === 0
  report.failedChecks = failed
  await writeFile('artifacts/v4.9/report.json', `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
  if (!report.passed) process.exitCode = 1
} finally {
  productionServer?.kill()
  await writeFile(contentPath, rawContent)
  await browser.close()
}
