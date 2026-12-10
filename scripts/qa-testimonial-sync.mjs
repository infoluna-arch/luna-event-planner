import 'dotenv/config'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chromium } from 'playwright'

const web = process.env.TEST_WEB_ORIGIN || 'http://localhost:5173'
const api = process.env.TEST_API_ORIGIN || web
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const artifactDir = 'artifacts/testimonial-sync'
fs.mkdirSync(artifactDir, { recursive: true })

const browser = await chromium.launch({ headless: true, executablePath: chrome })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const publicContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const admin = await context.newPage()
const errors = []
admin.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
admin.on('pageerror', (error) => errors.push(error.message))
let original
let testId = ''

const save = async (content) => {
  const response = await context.request.put(`${api}/api/admin/content`, { data: content })
  assert.equal(response.ok(), true, await response.text())
  const result = await response.json()
  assert.equal(result.message, 'Changes published and verified.')
  return result.content
}

const publicContent = async () => {
  const response = await publicContext.request.get(`${api}/api/content`)
  assert.equal(response.ok(), true, await response.text())
  assert.match(response.headers()['cache-control'] || '', /max-age=0/)
  return response.json()
}

try {
  await admin.goto(`${web}/admin`, { waitUntil: 'networkidle' })
  if (await admin.locator('input[type="password"]').count()) {
    assert(process.env.ADMIN_PASSWORD, 'ADMIN_PASSWORD is required for testimonial QA.')
    await admin.locator('input[type="password"]').fill(process.env.ADMIN_PASSWORD)
    await admin.getByRole('button', { name: /open dashboard/i }).click()
  }
  await admin.getByRole('heading', { name: 'Dashboard' }).waitFor()

  const originalResponse = await context.request.get(`${api}/api/admin/content`)
  assert.equal(originalResponse.ok(), true, await originalResponse.text())
  original = await originalResponse.json()
  testId = `testimonial-sync-qa-${Date.now()}`
  const initialText = `Controlled testimonial sync ${Date.now()}`
  const editedText = `${initialText} edited and verified`
  const testRecord = { id: testId, name: 'Controlled QA Client', eventType: 'QA Event', text: initialText, image: '', eventDate: '', location: 'Coimbatore', featured: false, visible: true }

  let saved = await save({ ...original, testimonials: [...original.testimonials, testRecord] })
  assert(saved.testimonials.some((item) => item.id === testId && item.text === initialText))
  let publicResult = await publicContent()
  assert(publicResult.testimonials.some((item) => item.id === testId && item.text === initialText))

  const publicPage = await publicContext.newPage()
  publicPage.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  publicPage.on('pageerror', (error) => errors.push(error.message))
  await publicPage.goto(web, { waitUntil: 'networkidle' })
  await publicPage.getByText(initialText, { exact: true }).waitFor()
  await publicPage.locator('#testimonials').screenshot({ path: `${artifactDir}/created-desktop.png` })

  saved = await save({ ...saved, testimonials: saved.testimonials.map((item) => item.id === testId ? { ...item, text: editedText } : item) })
  publicResult = await publicContent()
  assert(publicResult.testimonials.some((item) => item.id === testId && item.text === editedText))
  await publicPage.reload({ waitUntil: 'networkidle' })
  await publicPage.getByText(editedText, { exact: true }).waitFor()
  assert.equal(await publicPage.getByText(initialText, { exact: true }).count(), 0)
  await publicPage.locator('#testimonials').screenshot({ path: `${artifactDir}/edited-desktop.png` })

  saved = await save({ ...saved, testimonials: saved.testimonials.map((item) => item.id === testId ? { ...item, visible: false } : item) })
  publicResult = await publicContent()
  assert.equal(publicResult.testimonials.some((item) => item.id === testId), false, 'Unpublished testimonials must not be exposed by the public endpoint.')
  const adminResult = await context.request.get(`${api}/api/admin/content`).then((response) => response.json())
  assert(adminResult.testimonials.some((item) => item.id === testId && !item.visible), 'The admin endpoint must retain unpublished testimonials.')
  await publicPage.reload({ waitUntil: 'networkidle' })
  assert.equal(await publicPage.getByText(editedText, { exact: true }).count(), 0)

  saved = await save({ ...saved, testimonials: saved.testimonials.map((item) => item.id === testId ? { ...item, visible: true } : item) })
  publicResult = await publicContent()
  assert(publicResult.testimonials.some((item) => item.id === testId && item.text === editedText))
  await publicPage.reload({ waitUntil: 'networkidle' })
  await publicPage.getByText(editedText, { exact: true }).waitFor()

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const mobile = await mobileContext.newPage()
  await mobile.goto(web, { waitUntil: 'networkidle' })
  await mobile.getByText(editedText, { exact: true }).waitFor()
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false)
  await mobile.locator('#testimonials').screenshot({ path: `${artifactDir}/republished-mobile.png` })
  await mobileContext.close()
  await publicPage.close()

  assert.equal(errors.length, 0, errors.join(' | '))
  console.log(JSON.stringify({ created: true, edited: true, unpublishedHiddenFromApiAndFrontend: true, republished: true, desktop: true, mobile: true, horizontalOverflow: false, consoleErrors: 0, screenshots: artifactDir }, null, 2))
} finally {
  if (original) {
    const cleanup = await context.request.put(`${api}/api/admin/content`, { data: original })
    assert.equal(cleanup.ok(), true, 'Controlled testimonial cleanup failed.')
    const cleaned = await context.request.get(`${api}/api/content`).then((response) => response.json())
    assert.equal(cleaned.testimonials.some((item) => item.id === testId), false, 'Controlled testimonial remains after cleanup.')
  }
  await publicContext.close()
  await browser.close()
}
