import 'dotenv/config'
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
const password = process.env.ADMIN_PASSWORD
if (!password) throw new Error('ADMIN_PASSWORD is required for V4.8 diagnostics.')

await mkdir('artifacts/v4.8', { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))

try {
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: 'Open dashboard' }).click()
  await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  const content = await page.evaluate(() => fetch('/api/content').then((response) => response.json()))
  const themes = []
  for (const theme of content.themes) {
    await page.goto(`${base}/?themePreview=${theme.id}&animation=diagnostic-${theme.id}`, { waitUntil: 'networkidle' })
    themes.push({
      id: theme.id,
      configured: theme.entranceType,
      rendered: await page.locator('.festival-entrance').getAttribute('class').catch(() => null),
    })
    if (theme.id === 'evergreen') await page.screenshot({ path: 'artifacts/v4.8/before-evergreen.png' })
    if (theme.id === 'diwali') await page.screenshot({ path: 'artifacts/v4.8/before-diwali.png' })
  }
  await writeFile('artifacts/v4.8/diagnosis-before.json', `${JSON.stringify({ themes, errors }, null, 2)}\n`)
  console.log(JSON.stringify({ themes, errors }, null, 2))
} finally {
  await browser.close()
}
