import 'dotenv/config'
import { chromium } from 'playwright'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'

const phase = process.env.GALLERY_QA_PHASE || 'after'
const base = process.env.QA_BASE_URL || 'http://localhost:5173'
const password = process.env.ADMIN_PASSWORD
const contentPath = new URL('../data/content.json', import.meta.url)
const rawContent = await readFile(contentPath)
const report = { phase }
const errors = []
let uploadedPath = ''

if (!password) throw new Error('ADMIN_PASSWORD is required for gallery QA.')
await mkdir('artifacts/gallery-admin', { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))

const jsonFetch = (url, options) => page.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })

async function openGallery() {
  await page.getByRole('button', { name: 'Our Work / Gallery', exact: true }).click()
  await page.getByRole('heading', { name: 'Gallery photographs' }).waitFor()
}

async function capture(viewport, name) {
  await page.setViewportSize(viewport)
  await page.waitForTimeout(250)
  const metrics = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.admin-photo-grid article')]
    const toolbar = document.querySelector('.gallery-manager-toolbar')
    const panel = document.querySelector('.gallery-manager-toolbar')?.closest('.admin-panel')
    const overlap = cards.some((card) => {
    const children = [...card.querySelectorAll('button, select, .photo-replace')].filter((element) => getComputedStyle(element).display !== 'none')
      return children.some((first, index) => children.slice(index + 1).some((second) => {
        const a = first.getBoundingClientRect(), b = second.getBoundingClientRect()
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
      }))
    })
    return {
      viewport: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      panelWidth: Math.round(panel?.getBoundingClientRect().width || 0),
      toolbarWidth: Math.round(toolbar?.getBoundingClientRect().width || 0),
      columns: new Set(cards.map((card) => Math.round(card.getBoundingClientRect().left))).size,
      cardWidths: cards.map((card) => Math.round(card.getBoundingClientRect().width)),
      cardHeights: cards.map((card) => Math.round(card.getBoundingClientRect().height)),
      imageRatios: cards.map((card) => { const image = card.querySelector('img'); const box = image?.getBoundingClientRect(); return box ? Number((box.width / box.height).toFixed(2)) : 0 }),
      overlap,
    }
  })
  await page.screenshot({ path: `artifacts/gallery-admin/${phase}-${name}.png`, fullPage: true })
  return metrics
}

try {
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: 'Open dashboard' }).click()
  await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  const original = (await jsonFetch('/api/content')).data
  const sourcePhotos = original.gallery.flatMap((category) => category.images?.length ? category.images : [{ id: `${category.id}-source`, url: category.image, width: 1400, height: 934, ratio: 1.5, orientation: 'Landscape', visible: true, featured: false }])
  const fixture = structuredClone(original)
  fixture.gallery[0].images = Array.from({ length: 12 }, (_, index) => ({ ...sourcePhotos[index % sourcePhotos.length], id: `gallery-css-${index}`, featured: index === 0, visible: true }))
  await jsonFetch('/api/admin/content', { method: 'PUT', body: JSON.stringify(fixture) })
  await page.reload({ waitUntil: 'networkidle' })
  await openGallery()

  report.desktop = await capture({ width: 1440, height: 1000 }, 'desktop')
  report.tablet = await capture({ width: 820, height: 1000 }, 'tablet')
  report.mobile = await capture({ width: 390, height: 844 }, 'mobile')

  if (phase === 'after') {
    await page.setViewportSize({ width: 1440, height: 1000 })
    const cards = page.locator('.admin-photo-grid article')
    const firstId = await cards.first().locator('img').getAttribute('src')
    await cards.first().getByRole('button', { name: 'Move image later' }).click()
    report.reorderWorks = await cards.nth(1).locator('img').getAttribute('src') === firstId

    const countBeforeMove = await cards.count()
    await cards.first().locator('.photo-move select').selectOption(fixture.gallery[1].id)
    report.categoryMoveWorks = await page.locator('.admin-photo-grid article').count() === countBeforeMove - 1

    page.once('dialog', (dialog) => dialog.accept())
    const countBeforeDelete = await page.locator('.admin-photo-grid article').count()
    await page.locator('.admin-photo-grid article').first().getByRole('button', { name: 'Remove image' }).click()
    report.deleteWorks = await page.locator('.admin-photo-grid article').count() === countBeforeDelete - 1

    const uploadInput = page.locator('.gallery-multi-upload input')
    await uploadInput.setInputFiles('public/assets/gallery-weddings.jpg')
    await page.getByText(/uploaded\. Publish changes/i).waitFor()
    report.uploadWorks = await page.locator('.admin-photo-grid article').count() === countBeforeDelete
    const draftImages = await page.locator('.admin-photo-grid article img').evaluateAll((images) => images.map((image) => image.getAttribute('src')))
    uploadedPath = draftImages.find((path) => path?.startsWith('/uploads/') && !sourcePhotos.some((photo) => photo.url === path)) || ''

    await page.getByRole('button', { name: 'Publish changes' }).click()
    await page.getByRole('button', { name: 'Published' }).waitFor()
    const persisted = (await jsonFetch('/api/content')).data
    report.persistenceWorks = persisted.gallery[0].images.length === countBeforeDelete

    await page.goto(`${base}/`, { waitUntil: 'networkidle' })
    report.publicPortfolioWorks = await page.locator('#gallery .gallery-card').count() > 0
    report.publicNoOverflow = await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
    await page.goto(`${base}/?themePreview=diwali&animation=gallery`, { waitUntil: 'networkidle' })
    report.festivalCompatibility = await page.locator('.themed-site').getAttribute('data-theme') === 'diwali' && await page.locator('#gallery .gallery-card').count() > 0
  }
} catch (error) {
  report.fatal = error instanceof Error ? error.message : String(error)
} finally {
  await writeFile(contentPath, rawContent)
  if (/^\/uploads\/[a-zA-Z0-9.-]+$/.test(uploadedPath)) await unlink(new URL(`../public${uploadedPath}`, import.meta.url)).catch(() => {})
  report.consoleErrors = errors
  report.passed = phase === 'before' ? !report.fatal : !report.fatal && !errors.length && ['reorderWorks','categoryMoveWorks','deleteWorks','uploadWorks','persistenceWorks','publicPortfolioWorks','publicNoOverflow','festivalCompatibility'].every((key) => report[key] === true) && [report.desktop, report.tablet, report.mobile].every((item) => item.scrollWidth === item.viewport && !item.overlap)
  console.log(JSON.stringify(report, null, 2))
  await browser.close()
}
