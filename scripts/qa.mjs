import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

await mkdir('artifacts', { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
})

const results = []
for (const viewport of [{ name: 'desktop', width: 1440, height: 1000 }, { name: 'mobile', width: 390, height: 844 }]) {
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  for (const section of await page.locator('main > section').all()) {
    await section.scrollIntoViewIfNeeded()
  }
  await page.waitForTimeout(250)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: `artifacts/${viewport.name}-viewport.png` })
  await page.screenshot({ path: `artifacts/${viewport.name}-full.png`, fullPage: true })

  const measurements = await page.evaluate(() => ({
    title: document.title,
    sections: document.querySelectorAll('main > section').length,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    images: [...document.images].map((image) => ({ src: image.getAttribute('src'), loaded: image.complete && image.naturalWidth > 0 })),
    overflowElements: [...document.querySelectorAll('*')].filter((element) => element.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 8).map((element) => `${element.tagName.toLowerCase()}.${element.className}`),
  }))

  if (viewport.name === 'mobile') {
    await page.getByRole('button', { name: 'Open menu' }).click()
    measurements.mobileMenuVisible = await page.getByRole('navigation', { name: 'Mobile navigation' }).isVisible()
  }

  await page.locator('button.button:visible').filter({ hasText: 'Plan Your Event' }).first().click()
  measurements.dialogVisible = await page.getByRole('dialog').isVisible()
  await page.getByLabel('Name').fill('Test Guest')
  await page.getByLabel('Email').fill('test@example.com')
  await page.locator('select[name="eventType"]').selectOption({ label: 'Weddings' })
  await page.getByLabel('Tell us what you’re imagining').fill('A small evening celebration.')
  await page.getByRole('button', { name: 'Review enquiry' }).click()
  measurements.formFeedback = await page.getByRole('status').textContent()
  measurements.formHonest = measurements.formFeedback?.includes('not configured yet')
  await page.getByRole('button', { name: 'Close enquiry form' }).click()
  await page.locator('#testimonials').scrollIntoViewIfNeeded()
  const before = await page.locator('.testimonial-copy blockquote').textContent()
  await page.getByRole('button', { name: 'Next testimonial' }).click()
  const after = await page.locator('.testimonial-copy blockquote').textContent()
  measurements.sliderChanged = before !== after
  measurements.errors = errors
  results.push({ viewport, ...measurements })
  await page.close()
}

console.log(JSON.stringify(results, null, 2))
await browser.close()
