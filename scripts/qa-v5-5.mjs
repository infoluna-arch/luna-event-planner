import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, request } from 'playwright'
import sharp from 'sharp'

const baseUrl = process.env.QA_BASE_URL || 'http://localhost:5173'
const healthSecret = process.env.QA_HEALTH_CHECK_SECRET || 'local-v5-5-health-test'
if (!process.env.ADMIN_PASSWORD) throw new Error('ADMIN_PASSWORD is required.')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const artifacts = path.join(root, 'artifacts', 'v5-5')
const sample = path.join(root, 'public', 'assets', 'gallery-weddings.jpg')
const sampleTwo = path.join(root, 'public', 'assets', 'gallery-corporate.jpg')
await fs.mkdir(artifacts, { recursive: true })

const http = await request.newContext({ baseURL: baseUrl.replace(':5173', ':8787') })
const unauthorized = await http.post('/api/internal/health-check', { headers: { authorization: 'Bearer invalid-secret' } })
const timeout = await http.post('/api/internal/health-check', { headers: { authorization: `Bearer ${healthSecret}`, 'x-health-simulation': 'timeout' } })
const timeoutBody = await timeout.json()
if (unauthorized.status() !== 401) throw new Error(`Unauthorized health check returned ${unauthorized.status()}.`)
if (timeout.status() !== 503 || timeoutBody.errorCategory !== 'timeout' || timeoutBody.attempts !== 2) throw new Error('Timeout simulation was not classified and retried correctly.')
if (JSON.stringify(timeoutBody).includes(healthSecret)) throw new Error('Health secret leaked in the endpoint response.')

const workflow = await fs.readFile(path.join(root, '.github', 'workflows', 'supabase-health-check.yml'), 'utf8')
if (!workflow.includes("cron: '30 2,6,10,14,18,22 * * *'")) throw new Error('The six-times-daily health schedule is missing.')

const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
const page = await context.newPage()
const errors = []
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' })
await page.locator('input[type="password"]').fill(process.env.ADMIN_PASSWORD)
await page.getByRole('button', { name: 'Open dashboard' }).click()
await page.getByRole('button', { name: 'Logo & Branding', exact: true }).click()

await page.locator('.upload-field input[type="file"]').first().setInputFiles(sample)
await page.getByRole('dialog', { name: 'Save a copy of your image' }).waitFor()
const reminderText = await page.getByRole('dialog').innerText()
if (!reminderText.includes('A database backup does not replace a copy of your uploaded image.')) throw new Error('Backup distinction message is missing.')
if (!reminderText.includes(path.basename(sample))) throw new Error('Uploaded filename is missing from the reminder.')
await page.screenshot({ path: path.join(artifacts, 'backup-reminder-desktop.png'), fullPage: true })
const downloadPromise = page.waitForEvent('download')
await page.getByRole('button', { name: 'Download Image' }).click()
const download = await downloadPromise
const downloadedPath = path.join(artifacts, download.suggestedFilename())
await download.saveAs(downloadedPath)
const downloadedMetadata = await sharp(downloadedPath).metadata()
if (!downloadedMetadata.width || !downloadedMetadata.height) throw new Error('Downloaded backup is not a usable image.')
await page.getByRole('button', { name: 'Done' }).click()

await page.getByRole('button', { name: 'Our Work / Gallery', exact: true }).click()
await page.locator('.gallery-multi-upload input').setInputFiles([sample, sampleTwo])
await page.getByRole('dialog').waitFor()
const batchCount = await page.locator('.backup-reminder-list article').count()
if (batchCount !== 2) throw new Error(`Expected two images in the batch reminder, received ${batchCount}.`)
await page.screenshot({ path: path.join(artifacts, 'backup-reminder-batch.png'), fullPage: true })
await page.setViewportSize({ width: 390, height: 844 })
await page.screenshot({ path: path.join(artifacts, 'backup-reminder-mobile.png'), fullPage: true })
await page.getByRole('button', { name: 'Done' }).click()

await page.setViewportSize({ width: 1440, height: 1000 })
await page.getByRole('button', { name: 'Blog Management', exact: true }).click()
await page.getByRole('button', { name: 'Create blog' }).click()
await page.locator('.blog-upload input').setInputFiles(sample)
await page.getByRole('dialog').waitFor()
const blogReminder = await page.getByRole('dialog').isVisible()
await page.getByRole('button', { name: 'Done' }).click()
await page.locator('.blog-upload input').setInputFiles({ name: 'not-an-image.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') })
await page.locator('.blog-admin-notice.error').waitFor()
const falseSuccess = await page.getByRole('dialog').isVisible().catch(() => false)

await browser.close()
await http.dispose()
if (!blogReminder || falseSuccess) throw new Error('Blog upload reminder success/failure behavior is incorrect.')
if (errors.length) throw new Error(`Browser console errors: ${errors.join(' | ')}`)

console.log(JSON.stringify({
  unauthorizedRejected: true,
  timeoutClassified: timeoutBody.errorCategory,
  timeoutAttempts: timeoutBody.attempts,
  scheduleRunsPerDay: 6,
  sharedUploaderReminder: true,
  galleryBatchImages: batchCount,
  blogUploaderReminder: blogReminder,
  failedUploadFalseSuccess: falseSuccess,
  downloadedFilename: download.suggestedFilename(),
  downloadedImage: `${downloadedMetadata.width}x${downloadedMetadata.height}`,
  consoleErrors: errors.length,
  screenshots: 'artifacts/v5-5',
}, null, 2))
