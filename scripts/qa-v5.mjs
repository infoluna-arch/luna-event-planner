import 'dotenv/config'
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const devBase = process.env.QA_BASE_URL || 'http://localhost:5173'
const productionBase = 'http://localhost:8793'
const password = process.env.ADMIN_PASSWORD
const contentPath = new URL('../data/content.json', import.meta.url)
const rawContent = await readFile(contentPath)
const report = { gradients: {}, serviceDestinations: {}, socialThemes: {}, screenshots: [] }
const errors = []
let productionServer
if (!password) throw new Error('ADMIN_PASSWORD is required for V5.0 QA.')
await mkdir('artifacts/v5.0', { recursive: true })

const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const adminContext = await browser.newContext({ viewport: { width: 1440, height: 960 } })
const adminPage = await adminContext.newPage()
const listen = (page) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('requestfailed', (request) => errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText})`))
}
listen(adminPage)

const pageJson = (url, options) => adminPage.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })
const save = (content) => pageJson('/api/admin/content', { method: 'PUT', body: JSON.stringify(content) })
const waitForServer = async (url, attempts = 50) => {
  for (let index = 0; index < attempts; index += 1) {
    try { const response = await fetch(url); if (response.ok) return } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`Server did not become ready: ${url}`)
}
const sampleSocials = { instagram: 'https://instagram.com/luna-event-planners', facebook: 'https://facebook.com/luna-event-planners', linkedin: 'https://linkedin.com/company/luna-event-planners' }

async function homePage(context, theme = 'evergreen') {
  const page = await context.newPage()
  listen(page)
  await page.goto(`${devBase}/?themePreview=${theme}&animation=v5-${Date.now()}`, { waitUntil: 'networkidle' })
  await page.locator('.hero-frame').waitFor({ state: 'attached' })
  await page.locator('.festival-entrance').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {})
  return page
}

try {
  await adminPage.goto(`${devBase}/admin`, { waitUntil: 'networkidle' })
  await adminPage.locator('input[type="password"]').fill(password)
  await adminPage.getByRole('button', { name: 'Open dashboard' }).click()
  await adminPage.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  const original = (await pageJson('/api/content')).data
  const withSocials = { ...structuredClone(original), footer: { ...original.footer, ...sampleSocials } }
  const saved = await save(withSocials)
  report.adminSocialUpdateSaved = saved.status === 200

  const page = await homePage(adminContext)
  report.gradients = await page.evaluate(() => {
    const hero = getComputedStyle(document.querySelector('.hero-frame'))
    const about = getComputedStyle(document.querySelector('.about-image'), '::after')
    return {
      heroBackground: hero.backgroundImage,
      heroMask: hero.maskImage || hero.webkitMaskImage,
      heroBorderTop: hero.borderTopWidth,
      heroPointerEvents: hero.pointerEvents,
      aboutBackground: about.backgroundImage,
      aboutMask: about.maskImage || about.webkitMaskImage,
      aboutBorderTop: about.borderTopWidth,
      aboutPointerEvents: about.pointerEvents,
    }
  })
  report.premiumFadesApplied = report.gradients.heroBackground.includes('linear-gradient') && report.gradients.aboutBackground.includes('linear-gradient') && Number.parseFloat(report.gradients.heroBorderTop) > 0 && Number.parseFloat(report.gradients.aboutBorderTop) > 0 && report.gradients.heroPointerEvents === 'none' && report.gradients.aboutPointerEvents === 'none'
  await page.locator('.hero').screenshot({ path: 'artifacts/v5.0/after-hero-evergreen.png' }); report.screenshots.push('after-hero-evergreen.png')
  await page.locator('.about').screenshot({ path: 'artifacts/v5.0/after-about-evergreen.png' }); report.screenshots.push('after-about-evergreen.png')
  await page.locator('.services').screenshot({ path: 'artifacts/v5.0/after-services-desktop.png' }); report.screenshots.push('after-services-desktop.png')

  const expectedGalleries = { Weddings: '/gallery/weddings', 'Corporate Events': '/gallery/corporate-events', Birthdays: '/gallery/birthdays', 'Social Gatherings': '/gallery/social-gatherings' }
  for (const [name, pathname] of Object.entries(expectedGalleries)) {
    await page.goto(`${devBase}/?themePreview=evergreen`, { waitUntil: 'networkidle' })
    const card = page.getByRole('link', { name: `Explore ${name}`, exact: true })
    const href = await card.getAttribute('href')
    await Promise.all([page.waitForURL((url) => url.pathname === pathname), card.click()])
    report.serviceDestinations[name] = { href, reached: new URL(page.url()).pathname, passed: href === pathname && new URL(page.url()).pathname === pathname }
  }
  for (const name of ['Event Design', 'Food & Catering']) {
    await page.goto(`${devBase}/?themePreview=evergreen`, { waitUntil: 'networkidle' })
    const card = page.locator('.service-item').filter({ hasText: name }).first()
    await card.click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    const selected = await dialog.locator('fieldset.service-selector').first().getByRole('button', { name, exact: true }).getAttribute('aria-pressed')
    report.serviceDestinations[name] = { destination: 'enquiry', selected, passed: selected === 'true' }
    await dialog.getByRole('button', { name: 'Close enquiry form' }).click()
  }
  report.allServiceCardsWork = Object.values(report.serviceDestinations).every((item) => item.passed)
  report.serviceCardsSemantic = await page.locator('.service-item').evaluateAll((items) => items.every((item) => ['A', 'BUTTON'].includes(item.tagName)))

  await page.goto(`${devBase}/?themePreview=evergreen`, { waitUntil: 'networkidle' })
  const credit = page.getByRole('link', { name: 'Website by Dawnexus', exact: true })
  report.dawnexusCredit = { href: await credit.getAttribute('href'), target: await credit.getAttribute('target'), rel: await credit.getAttribute('rel') }
  report.dawnexusCreditSafe = report.dawnexusCredit.href === 'https://dawnexus.in/' && report.dawnexusCredit.target === '_blank' && report.dawnexusCredit.rel.includes('noopener') && report.dawnexusCredit.rel.includes('noreferrer') && await credit.evaluate((element) => element.closest('.footer-bottom') !== null)

  for (const theme of ['evergreen', 'holi']) {
    await save({ ...structuredClone(withSocials), themeSettings: { ...withSocials.themeSettings, manualThemeId: theme, manualOverrideUntil: '' } })
    await page.goto(devBase, { waitUntil: 'networkidle' })
    const socials = page.locator('.socials a')
    const links = await socials.evaluateAll((items) => items.map((item) => ({ label: item.getAttribute('aria-label'), href: item.getAttribute('href'), color: getComputedStyle(item).color, border: getComputedStyle(item).borderColor, target: item.getAttribute('target'), rel: item.getAttribute('rel') })))
    report.socialThemes[theme] = links
    await page.locator('.footer').screenshot({ path: `artifacts/v5.0/after-footer-${theme}.png` }); report.screenshots.push(`after-footer-${theme}.png`)
  }
  report.socialLinksUseAdminValues = Object.values(report.socialThemes).every((links) => links.length === 3 && links.every((link, index) => link.href === Object.values(sampleSocials)[index] && link.target === '_blank' && link.rel.includes('noopener')))
  report.socialColorsFollowTheme = report.socialThemes.evergreen.some((link, index) => link.color !== report.socialThemes.holi[index].color || link.border !== report.socialThemes.holi[index].border)

  const invalidSocials = { ...structuredClone(original), footer: { ...original.footer, instagram: 'javascript:alert(1)', facebook: '', linkedin: 'not-a-url' } }
  await save(invalidSocials)
  await page.goto(`${devBase}/?themePreview=evergreen`, { waitUntil: 'networkidle' })
  report.invalidSocialsShownDisabled = await page.locator('.socials a').count() === 0 && await page.locator('.socials span[aria-disabled="true"]').count() === 3
  await save(withSocials)
  await page.reload({ waitUntil: 'networkidle' })
  report.adminSocialUpdatePropagates = await page.locator('.socials a').count() === 3
  report.footerServiceMappingRemoved = await page.locator('.footer-service-link').count() === 0 && await page.locator('.footer h3', { hasText: 'Services' }).count() === 0

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const mobile = await homePage(mobileContext, 'holi')
  await mobile.locator('.services').screenshot({ path: 'artifacts/v5.0/after-services-mobile.png' }); report.screenshots.push('after-services-mobile.png')
  await mobile.locator('.about').screenshot({ path: 'artifacts/v5.0/after-about-mobile.png' }); report.screenshots.push('after-about-mobile.png')
  report.mobileNoOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  report.mobileCardsUsable = await mobile.locator('.service-item').count() === 6 && await mobile.locator('.service-item').evaluateAll((items) => items.every((item) => { const rect = item.getBoundingClientRect(); return rect.width > 100 && rect.height > 100 }))
  await mobileContext.close()

  const effectsEnabled = { ...structuredClone(withSocials), themeSettings: { ...withSocials.themeSettings, cursorEffectsEnabled: true, entranceAnimationsEnabled: true } }
  await save(effectsEnabled)
  const effectsPage = await adminContext.newPage(); listen(effectsPage)
  await effectsPage.goto(`${devBase}/?themePreview=holi&animation=v5-effects`, { waitUntil: 'domcontentloaded' })
  await effectsPage.locator('.festival-entrance').waitFor({ state: 'attached', timeout: 2200 })
  report.themeEffectsPreserved = await effectsPage.locator('.festival-cursor-effect').count() === 1 && await effectsPage.locator('.festival-entrance').getAttribute('data-entrance-effect') === original.themes.find((theme) => theme.id === 'holi').entranceType
  await effectsPage.close()
  await save(withSocials)
  report.enquiryStillUsable = await page.getByRole('button', { name: /Plan Your Event/ }).first().click().then(async () => page.getByRole('dialog').isVisible())
  await page.getByRole('button', { name: 'Close enquiry form' }).click()
  await page.close()

  await save(original)
  productionServer = spawn(process.execPath, ['server/index.mjs'], { cwd: process.cwd(), env: { ...process.env, API_PORT: '8793' }, stdio: 'ignore' })
  await waitForServer(`${productionBase}/api/content`)
  const productionContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const production = await productionContext.newPage(); listen(production)
  await production.goto(productionBase, { waitUntil: 'networkidle' })
  report.productionBuildWorks = await production.locator('.hero-frame').count() === 1 && await production.locator('.service-item').count() === original.services.filter((item) => item.visible).length && await production.getByRole('link', { name: 'Website by Dawnexus' }).getAttribute('href') === 'https://dawnexus.in/'
  await productionContext.close()
  productionServer.kill(); productionServer = undefined

  report.noBrowserErrors = errors.length === 0
  report.errors = errors
  const failed = Object.entries(report).filter(([, value]) => typeof value === 'boolean' && !value).map(([key]) => key)
  report.passed = failed.length === 0
  report.failedChecks = failed
  await writeFile('artifacts/v5.0/report.json', `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
  if (!report.passed) process.exitCode = 1
} finally {
  productionServer?.kill()
  await writeFile(contentPath, rawContent)
  await browser.close()
}
