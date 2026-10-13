import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
await mkdir('artifacts/v4.9', { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
const page = await context.newPage()
const checks = []

try {
  for (let refresh = 1; refresh <= 3; refresh += 1) {
    if (refresh === 1) await page.goto(base, { waitUntil: 'domcontentloaded' })
    else await page.reload({ waitUntil: 'domcontentloaded' })
    const theme = await page.locator('.themed-site').getAttribute('data-theme')
    const entrance = await page.locator('.festival-entrance').getAttribute('data-entrance-effect').catch(() => null)
    checks.push({ refresh, theme, entrance, sessionKeys: await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('luna-theme-entry:'))) })
    await page.screenshot({ path: `artifacts/v4.9/before-refresh-${refresh}.png`, fullPage: false })
  }
  await writeFile('artifacts/v4.9/diagnosis-before.json', `${JSON.stringify(checks, null, 2)}\n`)
  console.log(JSON.stringify(checks, null, 2))
} finally {
  await browser.close()
}
