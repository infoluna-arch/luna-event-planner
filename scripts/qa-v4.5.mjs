import 'dotenv/config'
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
const apiBase = process.env.QA_API_URL || 'http://localhost:8787'
const password = process.env.ADMIN_PASSWORD
const contentPath = new URL('../data/content.json', import.meta.url)
const enquiriesPath = new URL('../data/enquiries.json', import.meta.url)
const rawContent = await readFile(contentPath)
const rawEnquiries = await readFile(enquiriesPath)
const original = JSON.parse(rawContent)
const runToken = Date.now()
const report = {}
const consoleErrors = []
const failedRequests = []

if (!password) throw new Error('ADMIN_PASSWORD is required for Version 4.5 QA.')
await mkdir('artifacts/v4.5', { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
page.on('pageerror', (error) => consoleErrors.push(error.message))
page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()))
page.on('response', (response) => response.status() >= 400 && failedRequests.push(`${response.status()} ${response.url()}`))

const pageJson = (url, options) => page.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })

const computedColor = (selector, property) => page.locator(selector).evaluate((element, propertyName) => getComputedStyle(element).getPropertyValue(propertyName), property)
const normalizedColor = (color) => page.evaluate((value) => {
  const probe = document.createElement('span')
  probe.style.color = value
  document.body.append(probe)
  const result = getComputedStyle(probe).color
  probe.remove()
  return result
}, color)
const publicContent = async () => {
  const response = await fetch(`${apiBase}/api/content`)
  if (!response.ok) throw new Error(`Content API returned ${response.status}.`)
  return response.json()
}

async function openAdmin() {
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  if (await page.locator('input[type="password"]').count()) {
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: 'Open dashboard' }).click()
  }
  await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
}

async function openThemePreview(id) {
  await page.goto(`${base}/?themePreview=${encodeURIComponent(id)}&animation=qa-v45-${Date.now()}`, { waitUntil: 'networkidle' })
  await page.locator('.themed-site').waitFor()
  await page.locator('#testimonials').scrollIntoViewIfNeeded()
}

async function inspectTestimonialTheme(id) {
  const theme = original.themes.find((item) => item.id === id)
  await openThemePreview(id)
  const primary = await normalizedColor(theme.primary)
  const accent = await normalizedColor(theme.accent)
  const quote = await computedColor('.quote', 'color')
  const previous = page.getByRole('button', { name: 'Previous testimonial' })
  const next = page.getByRole('button', { name: 'Next testimonial' })
  const previousColor = await previous.evaluate((element) => getComputedStyle(element).color)
  const nextBackground = await next.evaluate((element) => getComputedStyle(element).backgroundColor)
  const activeDot = await page.locator('.slider-dots button[aria-current="true"]').evaluate((element) => getComputedStyle(element).backgroundColor)
  await previous.hover()
  await page.waitForTimeout(300)
  const previousHoverBackground = await previous.evaluate((element) => getComputedStyle(element).backgroundColor)
  await next.hover()
  await page.waitForTimeout(300)
  const nextHoverBackground = await next.evaluate((element) => getComputedStyle(element).backgroundColor)
  await previous.focus()
  const previousFocusOutline = await previous.evaluate((element) => getComputedStyle(element).outlineColor)
  return {
    theme: await page.locator('.themed-site').getAttribute('data-theme'),
    quote: quote === primary,
    previous: previousColor === accent,
    next: nextBackground === primary,
    activeDot: activeDot === primary,
    previousHover: previousHoverBackground === primary,
    nextHover: nextHoverBackground === accent,
    focus: previousFocusOutline === accent,
  }
}

async function submitEnquiry(name, serviceNames) {
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Plan Your Event/i }).first().click()
  const selector = page.locator('.service-selector').first()
  for (const serviceName of serviceNames) {
    const button = selector.getByRole('button', { name: serviceName, exact: true })
    await button.click()
    if (await button.getAttribute('aria-pressed') !== 'true') throw new Error(`${serviceName} did not remain selected.`)
  }
  await page.getByLabel('Full name').fill(name)
  await page.getByLabel('Email address').fill(`${name.toLowerCase().replaceAll(' ', '.')}.${runToken}@example.com`)
  await page.getByLabel('Phone number').fill('+91 98765 43000')
  await page.getByLabel('Event type').selectOption({ label: serviceNames[0] })
  await page.getByRole('button', { name: 'All of the Above', exact: true }).click()
  await page.getByLabel('Event notes').fill(`Version 4.5 verification ${runToken} for ${serviceNames.join(', ')}.`)
  await page.getByRole('button', { name: 'Send Inquiry' }).click()
  await page.getByRole('heading', { name: 'Thank you for getting in touch.' }).waitFor()
}

try {
  await openAdmin()
  await page.getByRole('button', { name: 'Festival Themes', exact: true }).click()
  await page.locator('.theme-editor').waitFor()
  const listMetrics = await page.locator('.theme-list').evaluate((element) => ({ clientHeight: element.clientHeight, scrollHeight: element.scrollHeight, overflowY: getComputedStyle(element).overflowY }))
  const editorMetrics = await page.locator('.theme-editor').evaluate((element) => ({ clientHeight: element.clientHeight, scrollHeight: element.scrollHeight, overflowY: getComputedStyle(element).overflowY }))
  report.themeListComplete = await page.locator('.theme-list button').count() === original.themes.length
  report.themeListIndependentScroll = listMetrics.scrollHeight > listMetrics.clientHeight && ['auto', 'scroll'].includes(listMetrics.overflowY)
  report.themeEditorIndependentScroll = editorMetrics.scrollHeight > editorMetrics.clientHeight && ['auto', 'scroll'].includes(editorMetrics.overflowY)

  const anniversary = page.locator('.theme-list button').filter({ hasText: 'Luna Anniversary' })
  await anniversary.dispatchEvent('click')
  await page.waitForTimeout(50)
  report.anniversarySelected = await anniversary.getAttribute('aria-current') === 'page' && await page.locator('.theme-editor h2').textContent() === 'Luna Anniversary'
  report.selectDoesNotActivate = (await publicContent()).themeSettings.manualThemeId === original.themeSettings.manualThemeId
  report.selectedThemeVisible = await anniversary.evaluate((button) => {
    const list = button.closest('.theme-list').getBoundingClientRect()
    const item = button.getBoundingClientRect()
    return item.top >= list.top && item.bottom <= list.bottom
  })
  await page.screenshot({ path: 'artifacts/v4.5/theme-manager-desktop.png', fullPage: false })

  await page.getByRole('button', { name: 'Activate now' }).click()
  report.activationPendingVisible = await page.getByText('Will activate when published', { exact: true }).isVisible() && await anniversary.getAttribute('aria-current') === 'page'
  await page.getByRole('button', { name: 'Publish changes' }).click()
  await page.getByRole('button', { name: 'Published', exact: true }).waitFor()
  report.activationUpdatesInPlace = await page.getByText(/Live now · manual/).last().isVisible() && await page.locator('.theme-editor h2').textContent() === 'Luna Anniversary'

  const independence = page.locator('.theme-list button').filter({ hasText: 'Independence Day' })
  await independence.dispatchEvent('click')
  await page.waitForTimeout(50)
  report.independenceSelected = await independence.getAttribute('aria-current') === 'page' && await page.locator('.theme-editor h2').textContent() === 'Independence Day'
  report.selectionStillDoesNotActivate = (await publicContent()).themeRuntime.activeThemeId === 'anniversary'

  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  report.adminMobileNoOverflow = await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  report.mobileThemeListScrollable = await page.locator('.theme-list').evaluate((element) => element.scrollHeight > element.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(element).overflowY))
  report.mobileSelectedThemeVisible = await independence.evaluate((button) => {
    const list = button.closest('.theme-list').getBoundingClientRect()
    const item = button.getBoundingClientRect()
    return item.top >= list.top && item.bottom <= list.bottom
  })
  await page.screenshot({ path: 'artifacts/v4.5/theme-manager-mobile.png', fullPage: false })
  await page.setViewportSize({ width: 1440, height: 1000 })

  const testimonialResults = {}
  for (const id of ['diwali', 'ramadan', 'pongal', 'christmas', 'valentines', 'evergreen']) testimonialResults[id] = await inspectTestimonialTheme(id)
  report.testimonialThemeColors = Object.entries(testimonialResults).every(([id, result]) => result.theme === id && Object.entries(result).filter(([key]) => key !== 'theme').every(([, value]) => value === true))
  report.testimonialThemeDetails = testimonialResults
  await page.locator('#testimonials').screenshot({ path: 'artifacts/v4.5/testimonial-evergreen.png' })

  const evergreen = original.themes.find((item) => item.id === 'evergreen')
  report.evergreenRestored = await page.locator('.themed-site').getAttribute('data-theme') === 'evergreen'
    && await page.locator('.theme-pattern-none').count() === 1
    && await page.locator('.theme-banner-image, .theme-decorative-image, .festival-entrance').count() === 0
    && await page.locator('.hero-title').textContent().then((text) => text.includes(evergreen.heading) && text.includes(evergreen.scriptHeading))
    && await page.locator('.site-header .logo').getAttribute('src') === original.branding.logoWhite

  await submitEnquiry('V45 Weddings QA', ['Weddings'])
  await submitEnquiry('V45 Corporate QA', ['Corporate Events'])
  await submitEnquiry('V45 Birthdays QA', ['Birthdays'])
  await submitEnquiry('V45 Combined QA', ['Weddings', 'Corporate Events', 'Birthdays', 'Social Gatherings'])
  const enquiries = (await pageJson('/api/admin/enquiries')).data
  const expected = {
    'V45 Weddings QA': ['Weddings'],
    'V45 Corporate QA': ['Corporate Events'],
    'V45 Birthdays QA': ['Birthdays'],
    'V45 Combined QA': ['Weddings', 'Corporate Events', 'Birthdays', 'Social Gatherings'],
  }
  report.enquiriesStored = Object.entries(expected).every(([name, services]) => {
    const enquiry = enquiries.find((item) => item.name === name)
    return services.every((service) => enquiry?.selectedServices?.some((item) => item.name === service)) && enquiry.selectedServices.length === services.length
  })
  await openAdmin()
  await page.getByRole('button', { name: 'Enquiries', exact: true }).click()
  report.adminEnquiryVisible = await page.getByText('V45 Combined QA', { exact: true }).isVisible()

  report.consoleErrors = consoleErrors
  report.failedRequests = failedRequests
  report.passed = Object.entries(report).filter(([key]) => !['testimonialThemeDetails', 'consoleErrors', 'failedRequests'].includes(key)).every(([, value]) => value === true) && consoleErrors.length === 0 && failedRequests.length === 0
} catch (error) {
  report.fatal = error instanceof Error ? error.message : String(error)
  report.consoleErrors = consoleErrors
  report.failedRequests = failedRequests
  report.passed = false
} finally {
  await browser.close()
  await writeFile(contentPath, rawContent)
  await writeFile(enquiriesPath, rawEnquiries)
  console.log(JSON.stringify(report, null, 2))
}
