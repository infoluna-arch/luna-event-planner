import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const baseUrl = process.env.QA_BASE_URL || 'https://www.lunaeventplanners.in'
if (!process.env.ADMIN_PASSWORD) throw new Error('ADMIN_PASSWORD is required.')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const artifacts = path.join(root, 'artifacts', 'v5-5')
const sample = path.join(root, 'public', 'assets', 'gallery-weddings.jpg')
await fs.mkdir(artifacts, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
const page = await context.newPage()
const errors = []
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })

await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' })
await page.locator('input[type="password"]').fill(process.env.ADMIN_PASSWORD)
await page.getByRole('button', { name: 'Open dashboard' }).click()
await page.getByRole('button', { name: 'Database Health', exact: true }).click()
await page.locator('.health-overview h2').waitFor({ timeout: 15_000 })
const healthStatus = (await page.locator('.health-overview h2').innerText()).trim()
const recordedChecks = await page.locator('.health-history article').count()
if (healthStatus !== 'Healthy' || recordedChecks < 1) throw new Error(`Unexpected production health state: ${healthStatus}, records: ${recordedChecks}.`)
await page.screenshot({ path: path.join(artifacts, 'production-health-dashboard.png'), fullPage: true })

await page.getByRole('button', { name: 'Logo & Branding', exact: true }).click()
await page.locator('.upload-field input[type="file"]').first().setInputFiles(sample)
await page.getByRole('dialog').waitFor()
const storedUrl = await page.locator('.backup-reminder-list img').getAttribute('src')
if (!storedUrl) throw new Error('Stored image URL is missing from the reminder.')
await page.locator('.backup-reminder-list img').evaluate((image) => new Promise((resolve, reject) => {
  const element = image
  if (element.complete && element.naturalWidth > 0) return resolve(true)
  element.addEventListener('load', () => resolve(true), { once: true })
  element.addEventListener('error', () => reject(new Error('Stored image preview failed to load.')), { once: true })
}))
const backendDownload = await page.evaluate(async ({ url, filename }) => {
  const response = await fetch(`/api/admin/image-backup?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`)
  const blob = await response.blob()
  return { status: response.status, size: blob.size, disposition: response.headers.get('content-disposition') || '' }
}, { url: storedUrl, filename: path.basename(sample) })
if (backendDownload.status !== 200 || backendDownload.size < 1_000 || !backendDownload.disposition.includes('attachment')) throw new Error('Authenticated backend image download failed.')

const downloadPromise = page.waitForEvent('download')
await page.getByRole('button', { name: 'Download Image' }).click()
const download = await downloadPromise
const downloadPath = path.join(artifacts, `production-${download.suggestedFilename()}`)
await download.saveAs(downloadPath)
const metadata = await sharp(downloadPath).metadata()
if (!metadata.width || !metadata.height) throw new Error('Production-downloaded image is unusable.')
await page.screenshot({ path: path.join(artifacts, 'production-backup-reminder.png'), fullPage: true })

await browser.close()
if (errors.length) throw new Error(`Production console errors: ${errors.join(' | ')}`)
console.log(JSON.stringify({ baseUrl, healthStatus, recordedChecks, backendDownloadStatus: backendDownload.status, backendDownloadBytes: backendDownload.size, downloadedImage: `${metadata.width}x${metadata.height}`, consoleErrors: errors.length, screenshots: 'artifacts/v5-5' }, null, 2))
