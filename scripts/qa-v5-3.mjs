import 'dotenv/config'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { promoteScheduledPosts } from '../server/blog-utils.mjs'

const web = 'http://localhost:5173'
const api = 'http://localhost:8787'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const artifactDir = 'artifacts/v5-3'
fs.mkdirSync(artifactDir, { recursive: true })

const promotion = promoteScheduledPosts([
  { id: 'due', status: 'scheduled', scheduledAt: '2020-01-01T00:00', scheduleTimezone: 'Asia/Kolkata' },
  { id: 'future', status: 'scheduled', scheduledAt: '2099-01-01T00:00', scheduleTimezone: 'Asia/Kolkata' },
], new Date('2026-10-13T06:30:00.000Z'))
assert.equal(promotion.posts[0].status, 'published')
assert.equal(promotion.posts[1].status, 'scheduled')

const browser = await chromium.launch({ headless: true, executablePath: chrome })
let createdId = ''
let request
let uploadedPath = ''

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('pageerror', (error) => consoleErrors.push(error.message))

  await page.goto(`${web}/admin`, { waitUntil: 'networkidle' })
  if (await page.locator('input[type="password"]').count()) {
    assert(process.env.ADMIN_PASSWORD, 'ADMIN_PASSWORD is required for the Version 5.3 QA test.')
    await page.locator('input[type="password"]').fill(process.env.ADMIN_PASSWORD)
    await page.getByRole('button', { name: /open dashboard/i }).click()
    await page.waitForLoadState('networkidle')
  }
  request = context.request

  const upload = await request.post(`${api}/api/admin/blog-image`, {
    multipart: { image: { name: 'v53-featured.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync('public/assets/gallery-weddings.jpg') } },
  })
  assert.equal(upload.ok(), true, await upload.text())
  const uploaded = await upload.json()
  assert.match(uploaded.url, /^\/uploads\/blog\/[a-f0-9]{24}\.webp$/)
  assert(uploaded.width > 0 && uploaded.height > 0)
  uploadedPath = path.resolve('public', uploaded.url.replace(/^\//, ''))

  const unique = Date.now()
  const slug = `version-5-3-qa-${unique}`
  const payload = {
    title: `Version 5.3 QA ${unique}`,
    slug,
    excerpt: 'A temporary article that verifies Luna blog publishing and search metadata.',
    content: '## Planning with clarity\n\nThis article verifies **safe Markdown** and public rendering.\n\n- Thoughtful details\n- Accessible images\n\n[Plan your event](/#contact)',
    featuredImage: uploaded.url,
    featuredImageWidth: uploaded.width,
    featuredImageHeight: uploaded.height,
    imageAlt: 'A candlelit wedding ceremony prepared by Luna Event Planners',
    seoTitle: 'Version 5.3 SEO QA | Luna Event Planners',
    metaDescription: 'Verification article for blog publishing, scheduling, structured data and dynamic sitemap behavior.',
    canonicalUrl: '', author: 'Luna Event Planners', category: 'Planning', tags: ['QA', 'SEO'],
    status: 'draft', scheduledAt: '', scheduleTimezone: 'Asia/Kolkata',
  }
  const createdResponse = await request.post(`${api}/api/admin/blogs`, { data: payload })
  assert.equal(createdResponse.status(), 201, await createdResponse.text())
  let post = await createdResponse.json()
  createdId = post.id

  assert.equal((await request.get(`${api}/api/blogs/${slug}`)).status(), 404)
  assert.equal((await request.get(`${api}/blog/${slug}`)).status(), 404)
  assert.doesNotMatch(await (await request.get(`${api}/sitemap.xml`)).text(), new RegExp(slug))

  post = await request.put(`${api}/api/admin/blogs/${createdId}`, { data: { ...post, excerpt: `${payload.excerpt} Edited.`, status: 'scheduled', scheduledAt: '2099-01-01T10:00' } }).then(async (response) => { assert.equal(response.ok(), true, await response.text()); return response.json() })
  assert.equal(post.status, 'scheduled')
  assert.equal(post.scheduledAt, '2099-01-01T10:00')
  assert.equal((await request.get(`${api}/api/blogs/${slug}`)).status(), 404)

  const preview = await request.get(`${api}/blog/preview/${createdId}`)
  assert.equal(preview.status(), 200)
  assert.match(await preview.text(), /noindex,nofollow/)

  post = await request.put(`${api}/api/admin/blogs/${createdId}`, { data: { ...post, status: 'scheduled', scheduledAt: '2020-01-01T00:00' } }).then((response) => response.json())
  assert.equal(post.status, 'published')
  const publicPost = await request.get(`${api}/api/blogs/${slug}`)
  assert.equal(publicPost.status(), 200)
  const seoPage = await request.get(`${api}/blog/${slug}`)
  const seoHtml = await seoPage.text()
  assert.equal(seoPage.status(), 200)
  assert.match(seoHtml, /Version 5.3 SEO QA/)
  assert.match(seoHtml, /name="description"/)
  assert.match(seoHtml, /rel="canonical"/)
  assert.match(seoHtml, /"BlogPosting"/)
  assert.match(seoHtml, /"BreadcrumbList"/)
  assert.match(seoHtml, /Planning with clarity/)
  assert.match(await (await request.get(`${api}/sitemap.xml`)).text(), new RegExp(slug))

  post = await request.put(`${api}/api/admin/blogs/${createdId}`, { data: { ...post, status: 'unpublished' } }).then((response) => response.json())
  assert.equal((await request.get(`${api}/api/blogs/${slug}`)).status(), 404)
  assert.doesNotMatch(await (await request.get(`${api}/sitemap.xml`)).text(), new RegExp(slug))

  post = await request.put(`${api}/api/admin/blogs/${createdId}`, { data: { ...post, status: 'published' } }).then((response) => response.json())
  const newSlug = `${slug}-updated`
  post = await request.put(`${api}/api/admin/blogs/${createdId}`, { data: { ...post, slug: newSlug, status: 'published' } }).then((response) => response.json())
  const oldRoute = await request.get(`${api}/blog/${slug}`, { maxRedirects: 0 })
  assert.equal(oldRoute.status(), 301)
  assert.equal(oldRoute.headers().location, `/blog/${newSlug}`)
  assert.equal((await request.get(`${api}/blog/missing-v53-post`)).status(), 404)

  const robots = await request.get(`${api}/robots.txt`)
  assert.equal(robots.status(), 200)
  assert.match(await robots.text(), /Sitemap: http:\/\/localhost:8787\/sitemap.xml/)
  const scheduler = await request.post(`${api}/api/internal/blog-publish`)
  assert.equal(scheduler.status(), process.env.SCHEDULER_SECRET ? 401 : 503)

  await page.goto(`${web}/admin`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Blog Management', exact: true }).click()
  await page.getByText(post.title, { exact: true }).waitFor()
  await page.locator('.blog-date-filter').fill(post.publishedAt.slice(0, 10))
  assert.equal(await page.getByText(post.title, { exact: true }).count(), 1)
  await page.locator('.blog-date-filter').fill('')
  await page.locator('.blog-admin').screenshot({ path: `${artifactDir}/admin-blog-desktop.png` })
  await page.getByRole('button', { name: new RegExp(post.title) }).click()
  await page.locator('.blog-image-preview').waitFor()
  assert.equal(await page.locator('.blog-image-preview').getAttribute('src'), uploaded.url)
  await page.locator('.blog-editor').screenshot({ path: `${artifactDir}/admin-blog-editor-desktop.png` })
  await page.setViewportSize({ width: 820, height: 1100 })
  await page.waitForTimeout(350)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false)
  await page.locator('.blog-editor').screenshot({ path: `${artifactDir}/admin-blog-editor-tablet.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(350)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false)
  await page.locator('.blog-editor').screenshot({ path: `${artifactDir}/admin-blog-editor-mobile.png` })
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.goto(`${web}/blog`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: post.title }).waitFor()
  await page.screenshot({ path: `${artifactDir}/blog-index-desktop.png`, fullPage: true })
  await page.getByRole('heading', { name: post.title }).click()
  await page.getByRole('heading', { name: 'Planning with clarity' }).waitFor()
  assert.equal(await page.locator('h1').innerText(), post.title)
  assert.equal(await page.locator('article figure img').getAttribute('alt'), payload.imageAlt)
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), `${web}/blog/${newSlug}`)
  await page.screenshot({ path: `${artifactDir}/blog-article-desktop.png`, fullPage: true })
  assert.equal(consoleErrors.length, 0, `Desktop console errors: ${consoleErrors.join(' | ')}`)

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const mobileErrors = []
  mobile.on('console', (message) => { if (message.type() === 'error') mobileErrors.push(message.text()) })
  mobile.on('pageerror', (error) => mobileErrors.push(error.message))
  await mobile.goto(`${web}/blog/${newSlug}`, { waitUntil: 'networkidle' })
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false)
  await mobile.screenshot({ path: `${artifactDir}/blog-article-mobile.png`, fullPage: true })
  assert.equal(mobileErrors.length, 0, `Mobile console errors: ${mobileErrors.join(' | ')}`)
  await mobile.close()

  console.log(JSON.stringify({ draftPrivate: true, scheduledPrivate: true, duePromoted: true, unpublishedPrivate: true, slugRedirect: 301, serverSeo: true, structuredData: true, sitemap: true, robots: true, imageUpload: true, desktopConsoleErrors: 0, mobileConsoleErrors: 0, mobileOverflow: false, screenshots: artifactDir }, null, 2))
} finally {
  if (createdId && request) {
    const cleanup = await request.delete(`${api}/api/admin/blogs/${createdId}`)
    assert.equal(cleanup.ok(), true, 'Temporary Version 5.3 blog could not be removed.')
  }
  await browser.close()
  if (uploadedPath && fs.existsSync(uploadedPath)) {
    const remaining = JSON.parse(fs.readFileSync('data/blogs.json', 'utf8'))
    if (!remaining.some((post) => path.resolve('public', String(post.featuredImage || '').replace(/^\//, '')) === uploadedPath)) {
      try { fs.unlinkSync(uploadedPath) } catch (error) { if (error.code !== 'EBUSY') throw error }
    }
  }
}
