import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

await mkdir('artifacts/v2', { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && errors.push(message.text()))
page.on('pageerror', (error) => errors.push(error.message))
const stamp = Date.now()
const customer = `QA Guest ${stamp}`

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByRole('heading', { name: 'We Create You Celebrate', exact: true }).waitFor()
await page.screenshot({ path: 'artifacts/v2/public-desktop.png', fullPage: true })
const publicChecks = await page.evaluate(() => ({
  logo: document.querySelector('.site-header .logo')?.getAttribute('src'),
  sections: document.querySelectorAll('main > section').length,
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}))

await page.getByRole('button', { name: /Get a Free Consultation/i }).first().click()
await page.getByLabel('Full name').fill(customer)
await page.getByLabel('Email address').fill(`qa-${stamp}@example.com`)
await page.getByLabel('Phone number').fill('+91 98765 43210')
await page.getByLabel('Event type').selectOption({ label: 'Weddings' })
await page.getByLabel('Event requirements').fill('QA workflow enquiry. Safe to delete.')
await page.getByRole('button', { name: 'Send enquiry' }).click()
await page.getByRole('heading', { name: 'Thank you for getting in touch.' }).waitFor()
const enquirySaved = await page.getByText('Your enquiry has been saved.').isVisible()

await page.goto('http://localhost:5173/admin', { waitUntil: 'networkidle' })
await page.locator('input[type="password"]').fill('1111')
await page.getByRole('button', { name: 'Open dashboard' }).click()
const wrongPasswordDenied = await page.getByRole('alert').getByText('Incorrect password.').isVisible()
await page.locator('input[type="password"]').fill('9566')
await page.getByRole('button', { name: 'Open dashboard' }).click()
await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
await page.reload({ waitUntil: 'networkidle' })
const sessionPersisted = await page.getByRole('heading', { name: 'Your website at a glance' }).isVisible()
await page.screenshot({ path: 'artifacts/v2/admin-dashboard.png', fullPage: true })

await page.getByRole('button', { name: 'Enquiries', exact: true }).click()
await page.getByText(customer).click()
await page.getByLabel('Update status').selectOption('Contacted')
await page.waitForFunction(async (name) => {
  const response = await fetch('/api/admin/enquiries')
  const items = await response.json()
  return items.some((item) => item.name === name && item.status === 'Contacted')
}, customer)
const enquiryVisible = await page.getByRole('heading', { name: customer }).isVisible()

await page.getByRole('button', { name: 'Hero Section', exact: true }).click()
const headingInput = page.getByLabel('Main heading')
const originalHeading = await headingInput.inputValue()
await headingInput.fill('We Create Beautifully')
await page.getByRole('button', { name: 'Publish changes' }).click()
await page.getByText('Changes published.').waitFor()
const publicPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await publicPage.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
const heroPersisted = await publicPage.getByRole('heading', { name: /We Create Beautifully/ }).isVisible()
await publicPage.close()

await headingInput.fill(originalHeading)
await page.getByRole('button', { name: 'Publish changes' }).click()
await page.getByText('Changes published.').waitFor()

await page.getByRole('button', { name: 'Posters', exact: true }).click()
await page.getByRole('button', { name: 'Add poster' }).click()
const poster = page.locator('.collection-list article').last()
await poster.getByRole('textbox', { name: 'Title', exact: true }).fill('QA Poster')
await poster.locator('input[type="file"]').setInputFiles('public/assets/gallery-weddings.jpg')
await page.waitForFunction(() => {
  const inputs = [...document.querySelectorAll('input[aria-label="Poster image path"]')]
  return inputs.some((input) => input.value.startsWith('/uploads/'))
})
const uploadPath = await poster.getByLabel('Poster image path').inputValue()
const uploadWorked = uploadPath.startsWith('/uploads/')
page.once('dialog', (dialog) => dialog.accept())
await poster.getByRole('button', { name: 'Delete poster' }).click()

await page.goto('http://localhost:5173/admin', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Logout' }).click()
await page.getByRole('heading', { name: 'Welcome back.' }).waitFor()
const logoutProtected = await page.getByRole('heading', { name: 'Welcome back.' }).isVisible()

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } })
await mobile.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await mobile.screenshot({ path: 'artifacts/v2/public-mobile.png', fullPage: true })
const mobileChecks = await mobile.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }))
await mobile.getByRole('button', { name: 'Open menu' }).click()
const mobileMenu = await mobile.getByRole('navigation', { name: 'Mobile navigation' }).isVisible()

console.log(JSON.stringify({ publicChecks, enquirySaved, wrongPasswordDenied, sessionPersisted, enquiryVisible, heroPersisted, uploadWorked, uploadPath, logoutProtected, mobileChecks, mobileMenu, errors }, null, 2))
await browser.close()
