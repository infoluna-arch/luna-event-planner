import 'dotenv/config'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chromium } from 'playwright'

const base = 'http://localhost:5173'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const artifactDir = 'artifacts/v5-2'
fs.mkdirSync(artifactDir, { recursive: true })

const browser = await chromium.launch({ headless: true, executablePath: chrome })
let createdId = ''
let authenticatedRequest = null

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const errors = []
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto(base, { waitUntil: 'networkidle' })
  assert.equal((await page.locator('.hero-kicker').innerText()).trim(), 'Decors & Caters')
  assert.equal(await page.locator('.themed-site').getAttribute('data-theme') !== null, true)
  await page.locator('.hero').screenshot({ path: `${artifactDir}/hero-desktop.png` })

  const footer = page.locator('footer')
  await footer.scrollIntoViewIfNeeded()
  assert.equal(await footer.getByText('Luna Event Planners © 2026', { exact: true }).count(), 1)
  const credit = footer.getByRole('link', { name: 'Website by Dawnexus' })
  assert.equal(await credit.getAttribute('href'), 'https://dawnexus.in/')
  assert.equal(await credit.getAttribute('target'), '_blank')
  assert.equal(await credit.getAttribute('rel'), 'noopener noreferrer')
  const copyBox = await footer.getByText('Luna Event Planners © 2026', { exact: true }).boundingBox()
  const creditBox = await credit.boundingBox()
  assert(copyBox && creditBox && creditBox.x > copyBox.x, 'Desktop credit should align to the right of copyright')
  await footer.screenshot({ path: `${artifactDir}/footer-desktop.png` })

  await page.getByRole('button', { name: /plan your event/i }).first().click()
  const modal = page.getByRole('dialog')
  assert.equal(await modal.locator('select[name="eventType"]').count(), 0)
  const serviceField = modal.locator('fieldset').first()
  for (const service of ['Weddings', 'Corporate Events', 'Birthdays', 'Social Gatherings', 'Event Design', 'Food & Catering']) {
    assert.equal(await serviceField.getByRole('button', { name: service, exact: true }).count(), 1)
  }
  await modal.screenshot({ path: `${artifactDir}/enquiry-single-service-field.png` })

  const unique = Date.now()
  const testName = `Version 5.2 QA ${unique}`
  await modal.locator('input[name="name"]').fill(testName)
  await modal.locator('input[name="email"]').fill(`v52-${unique}@example.com`)
  await modal.locator('input[name="phone"]').fill('+91 90000 00000')
  await modal.getByRole('button', { name: 'Weddings', exact: true }).click()
  await modal.getByRole('button', { name: 'Event Design', exact: true }).last().click()
  const responsePromise = page.waitForResponse((response) => response.url().endsWith('/api/enquiries') && response.request().method() === 'POST')
  await modal.getByRole('button', { name: /send inquiry/i }).click()
  const response = await responsePromise
  assert.equal(response.status(), 201)
  createdId = (await response.json()).id
  assert.match(await modal.innerText(), /Thank you for getting in touch/)

  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  if (await page.locator('input[type="password"]').count()) {
    await page.locator('input[type="password"]').fill(process.env.ADMIN_PASSWORD)
    await page.getByRole('button', { name: /open dashboard/i }).click()
    await page.waitForLoadState('networkidle')
  }
  await page.getByRole('button', { name: 'Enquiries', exact: true }).click()
  const row = page.getByRole('button', { name: new RegExp(testName) })
  assert.equal(await row.count(), 1)
  assert.match(await row.innerText(), /Weddings/)
  await row.click()
  const drawer = page.locator('.detail-drawer')
  assert.match(await drawer.innerText(), /Services\s+Weddings/)
  authenticatedRequest = context.request

  const liveContent = await context.request.get(`${base}/api/content`).then((result) => result.json())
  const mockContext = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const mockPage = await mockContext.newPage()
  let capturedPayload = null
  liveContent.services.push({ id: 'service-admin-qa', title: 'Admin-created QA Service', description: 'Temporary browser fixture', icon: 'Sparkles', destination: '#contact', visible: true })
  await mockPage.route('**/api/content*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(liveContent) }))
  await mockPage.route('**/api/enquiries', async (route) => {
    capturedPayload = JSON.parse(route.request().postData() || '{}')
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'mock-enquiry', message: 'Saved for QA.' }) })
  })
  await mockPage.goto(base, { waitUntil: 'networkidle' })
  await mockPage.getByRole('button', { name: /plan your event/i }).first().click()
  const mockModal = mockPage.getByRole('dialog')
  assert.equal(await mockModal.getByRole('button', { name: 'Admin-created QA Service', exact: true }).count(), 1)
  await mockModal.locator('input[name="name"]').fill('Dynamic Service QA')
  await mockModal.locator('input[name="email"]').fill('dynamic-service@example.com')
  await mockModal.locator('input[name="phone"]').fill('+91 90000 00001')
  await mockModal.getByRole('button', { name: 'Admin-created QA Service', exact: true }).click()
  await mockModal.getByRole('button', { name: 'Event Design', exact: true }).last().click()
  await mockModal.getByRole('button', { name: /send inquiry/i }).click()
  await mockPage.getByText('Thank you for getting in touch.').waitFor()
  assert.deepEqual(capturedPayload.selectedServiceIds, ['service-admin-qa'])
  assert.equal(Object.hasOwn(capturedPayload, 'eventType'), false)
  await mockContext.close()

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const mobileErrors = []
  mobile.on('console', (message) => { if (message.type() === 'error') mobileErrors.push(message.text()) })
  mobile.on('pageerror', (error) => mobileErrors.push(error.message))
  await mobile.goto(base, { waitUntil: 'networkidle' })
  assert.equal(await mobile.locator('.hero-kicker').innerText(), 'Decors & Caters')
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false)
  await mobile.locator('.hero').screenshot({ path: `${artifactDir}/hero-mobile.png` })
  await mobile.locator('footer').scrollIntoViewIfNeeded()
  await mobile.locator('footer').screenshot({ path: `${artifactDir}/footer-mobile.png` })
  assert.equal(errors.length, 0, `Desktop console errors: ${errors.join(' | ')}`)
  assert.equal(mobileErrors.length, 0, `Mobile console errors: ${mobileErrors.join(' | ')}`)
  await mobile.close()

  console.log(JSON.stringify({
    hero: 'Decors & Caters',
    footer: 'Luna Event Planners © 2026',
    credit: 'https://dawnexus.in/',
    duplicateEventTypeField: false,
    realSubmissionService: 'Weddings',
    adminDisplayVerified: true,
    dynamicAdminServiceVerified: true,
    desktopConsoleErrors: errors.length,
    mobileOverflow: false,
  }, null, 2))
} finally {
  if (createdId && authenticatedRequest) {
    const cleanup = await authenticatedRequest.delete(`${base}/api/admin/enquiries/${createdId}`)
    assert.equal(cleanup.ok(), true, 'The temporary QA enquiry could not be removed')
  }
  await browser.close()
}
