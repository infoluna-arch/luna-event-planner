import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
const report = {}
let originalContent
let testEnquiryId

page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && errors.push(message.text()))
await mkdir('artifacts/v3.5', { recursive: true })

const jsonFetch = (url, options) => page.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })

try {
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.locator('input[type="password"]').fill('9566')
  await page.getByRole('button', { name: 'Open dashboard' }).click()
  await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  originalContent = (await jsonFetch('/api/content')).data
  await page.getByRole('button', { name: 'Event Requirements' }).click()
  await page.getByRole('button', { name: 'Add requirement' }).click()
  await page.locator('.collection-list article').last().getByLabel('Requirement name').fill('Lighting & Production')
  await page.getByRole('button', { name: 'Publish changes' }).click()
  await page.getByRole('button', { name: 'Published' }).waitFor()
  report.adminRequirementSaved = (await jsonFetch('/api/content')).data.eventRequirements.some((item) => item.label === 'Lighting & Production')

  await page.goto(`${base}/`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Plan Your Event/i }).first().click()
  const name = page.getByLabel('Full name')
  const email = page.getByLabel('Email address')
  const phone = page.getByLabel('Phone number')
  await name.fill("Luna O'Neil-Smith")
  await email.fill('invalid-email')
  await phone.fill('+91 98765 43210')
  await email.focus(); await phone.focus()
  report.invalidEmailShown = await page.getByText('Enter a valid email address.').isVisible()
  report.valuesSurviveValidation = await name.inputValue() === "Luna O'Neil-Smith" && await phone.inputValue() === '+91 98765 43210'
  await email.fill('luna123+events@example.com')
  await phone.focus()
  await page.evaluate(() => document.getElementById('testimonials')?.scrollIntoView())
  await page.waitForTimeout(3400)
  report.focusStableAcrossRerender = await page.evaluate(() => document.activeElement?.getAttribute('name') === 'phone')
  report.numericEmailAccepted = await email.inputValue() === 'luna123+events@example.com' && !(await email.getAttribute('aria-invalid') === 'true')

  await page.getByLabel('Event type').selectOption({ label: 'Weddings' })
  await page.getByRole('button', { name: 'Weddings', exact: true }).click()
  const all = page.getByRole('button', { name: 'All of the Above', exact: true })
  await all.click()
  const requirementLabels = ['Food & Catering', 'Event Design', 'Lighting & Production']
  const requirementSelector = page.locator('.requirement-selector')
  report.adminRequirementVisible = await requirementSelector.getByRole('button', { name: 'Lighting & Production', exact: true }).isVisible()
  report.allSelectsCurrentRequirements = (await Promise.all(requirementLabels.map(async (label) => await requirementSelector.getByRole('button', { name: label, exact: true }).getAttribute('aria-pressed')))).every((value) => value === 'true')
  await requirementSelector.getByRole('button', { name: 'Event Design', exact: true }).click()
  report.allUpdatesAfterIndividualDeselect = await all.getAttribute('aria-pressed') === 'false'
  await all.click()
  await page.getByLabel('Event notes').fill('Stage 17 with 2026 styling and a vegetarian welcome dinner.')
  await page.getByLabel('Additional message').fill('Please contact us after 5:30 PM.')
  await page.screenshot({ path: 'artifacts/v3.5/enquiry-form.png' })
  await page.getByRole('button', { name: 'Send Inquiry' }).click()
  await page.getByRole('heading', { name: 'Thank you for getting in touch.' }).waitFor()
  report.enquirySubmitted = true

  const enquiries = (await jsonFetch('/api/admin/enquiries')).data
  const testEnquiry = enquiries.find((item) => item.email === 'luna123+events@example.com')
  testEnquiryId = testEnquiry?.id
  report.requirementSnapshotsSaved = requirementLabels.every((label) => testEnquiry?.eventRequirements?.some((item) => item.name === label))
  report.otherFieldsSaved = testEnquiry?.phone === '+91 98765 43210' && testEnquiry?.requirements.includes('Stage 17') && testEnquiry?.message.includes('5:30')

  await page.goto(`${base}/`, { waitUntil: 'networkidle' })
  await page.locator('#gallery').scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  report.portfolioRatios = await page.locator('.portfolio-set').first().locator('.gallery-card').evaluateAll((cards) => cards.map((card) => Number((card.getBoundingClientRect().width / card.getBoundingClientRect().height).toFixed(2))))
  report.mixedPortfolio = new Set(report.portfolioRatios).size >= 2 && report.portfolioRatios.some((ratio) => ratio < 1) && report.portfolioRatios.some((ratio) => ratio > 1)
  await page.screenshot({ path: 'artifacts/v3.5/desktop.png', fullPage: true })

  const tablet = await browser.newPage({ viewport: { width: 820, height: 1000 } })
  await tablet.goto(`${base}/`, { waitUntil: 'networkidle' })
  await tablet.locator('#gallery').scrollIntoViewIfNeeded(); await tablet.waitForTimeout(400)
  report.tabletNoOverflow = await tablet.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await tablet.screenshot({ path: 'artifacts/v3.5/tablet.png', fullPage: true })
  await tablet.close()

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await mobile.goto(`${base}/`, { waitUntil: 'networkidle' })
  await mobile.locator('#gallery').scrollIntoViewIfNeeded(); await mobile.waitForTimeout(400)
  report.mobileNoOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await mobile.screenshot({ path: 'artifacts/v3.5/mobile.png', fullPage: true })
  await mobile.close()

  const favicon = await page.request.get(`${base}/favicon.svg?v=35`)
  report.faviconLoads = favicon.ok() && (await favicon.text()).includes('#93e143')
  report.faviconReferences = await page.evaluate(() => [...document.querySelectorAll('link[rel*="icon"]')].map((link) => link.getAttribute('href')))
} finally {
  if (originalContent) await jsonFetch('/api/admin/content', { method: 'PUT', body: JSON.stringify(originalContent) }).catch(() => {})
  if (testEnquiryId) await jsonFetch(`/api/admin/enquiries/${testEnquiryId}`, { method: 'DELETE' }).catch(() => {})
  report.browserErrors = errors
  console.log(JSON.stringify(report, null, 2))
  await browser.close()
}
