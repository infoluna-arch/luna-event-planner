import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
const output = 'artifacts/v5.0'
await mkdir(output, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
page.on('requestfailed', (request) => errors.push(`Request failed: ${request.url()} (${request.failure()?.errorText})`))

await page.goto(base, { waitUntil: 'networkidle' })
await page.locator('.festival-entrance').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {})

for (const [name, selector] of [
  ['hero', '.hero'],
  ['services', '.services'],
  ['about', '.about'],
  ['footer', '.footer'],
]) {
  await page.locator(selector).screenshot({ path: `${output}/before-${name}.png` })
}

const diagnosis = await page.evaluate(() => ({
  theme: document.querySelector('.themed-site')?.getAttribute('data-theme'),
  heroFrame: document.querySelector('.hero-frame') ? getComputedStyle(document.querySelector('.hero-frame')).cssText : null,
  aboutFrame: document.querySelector('.about-image') ? getComputedStyle(document.querySelector('.about-image'), '::after').cssText : null,
  serviceTags: [...document.querySelectorAll('.service-item')].map((item) => ({ tag: item.tagName, title: item.querySelector('h3')?.textContent, href: item.getAttribute('href') })),
  socialLinks: [...document.querySelectorAll('.socials a')].map((item) => ({ label: item.getAttribute('aria-label'), href: item.getAttribute('href') })),
  dawnexusCredit: Boolean([...document.querySelectorAll('a')].find((item) => item.textContent?.trim() === 'Website by Dawnexus')),
}))
diagnosis.errors = errors

await writeFile(`${output}/diagnosis-before.json`, `${JSON.stringify(diagnosis, null, 2)}\n`)
console.log(JSON.stringify(diagnosis, null, 2))
await browser.close()
