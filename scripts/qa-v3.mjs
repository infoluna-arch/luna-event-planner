import { chromium } from 'playwright'
import { mkdir, unlink } from 'node:fs/promises'

const base = process.env.QA_BASE_URL || 'http://localhost:5173'
await mkdir('artifacts/v3', { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1024, height: 1536 } })
const browserErrors = []
page.on('pageerror', (error) => browserErrors.push(error.message))
page.on('console', (message) => message.type() === 'error' && !message.text().includes('Failed to load resource') && browserErrors.push(message.text()))

const report = {}
let originalContent
let enquiryId
let uploadedPath

const jsonFetch = (url, options) => page.evaluate(async ({ url, options }) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  return { status: response.status, data: await response.json().catch(() => ({})) }
}, { url, options })

try {
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.locator('input[type="password"]').fill('9566')
  await page.getByRole('button', { name: 'Open dashboard' }).click()
  await page.getByRole('heading', { name: 'Your website at a glance' }).waitFor()
  const initialResponse = await jsonFetch('/api/content')
  if (initialResponse.status !== 200 || !Array.isArray(initialResponse.data?.services)) throw new Error('The content API was not ready for the V3 test.')
  originalContent = initialResponse.data

  const withService = structuredClone(originalContent)
  withService.services.push({ id: 'service-v3-qa', title: 'Conference Planning', description: 'Temporary V3 workflow service.', icon: 'BriefcaseBusiness', destination: '#contact', visible: true })
  const servicePublish = await jsonFetch('/api/admin/content', { method: 'PUT', body: JSON.stringify(withService) })
  report.adminServicePublished = servicePublish.status === 200

  await page.goto(`${base}/`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Plan Your Event/i }).first().click()
  await page.waitForTimeout(250)
  const serviceSelector = page.locator('.service-selector').first()
  const serviceButtons = await serviceSelector.getByRole('button').allTextContents()
  report.dynamicServices = serviceButtons.includes('Conference Planning') && serviceButtons.includes('Food & Catering')
  await serviceSelector.getByRole('button', { name: 'Conference Planning', exact: true }).dispatchEvent('click')
  await serviceSelector.getByRole('button', { name: 'Weddings', exact: true }).dispatchEvent('click')
  await serviceSelector.getByRole('button', { name: 'Conference Planning', exact: true }).dispatchEvent('click')
  await serviceSelector.getByRole('button', { name: 'Conference Planning', exact: true }).dispatchEvent('click')
  await serviceSelector.getByRole('button', { name: 'Food & Catering', exact: true }).dispatchEvent('click')
  report.multiSelectAndDeselect = await serviceSelector.getByRole('button', { name: 'Conference Planning', exact: true }).getAttribute('aria-pressed') === 'true'
  report.cateringFollowup = await page.getByText('Catering preferences').isVisible()
  await page.getByRole('button', { name: 'Buffet', exact: true }).dispatchEvent('click')
  await page.getByLabel('Full name').fill('V3 QA Guest')
  await page.getByLabel('Email address').fill('v3-qa@example.com')
  await page.getByLabel('Phone number').fill('+91 98765 43210')
  await page.getByLabel('Event type').selectOption({ label: 'Weddings' })
  await page.getByRole('button', { name: 'All of the Above', exact: true }).click()
  await page.getByLabel('Event notes').fill('Stage and guest experience planning.')
  await page.getByLabel('Additional message').fill('Version 3 automated workflow test.')
  await page.getByRole('button', { name: 'Send Inquiry' }).click()
  await page.getByRole('heading', { name: 'Thank you for getting in touch.' }).waitFor()
  report.enquirySaved = true

  const enquiries = (await jsonFetch('/api/admin/enquiries')).data
  const enquiry = enquiries.find((item) => item.email === 'v3-qa@example.com')
  enquiryId = enquiry?.id
  report.serviceSnapshots = ['Weddings', 'Food & Catering', 'Conference Planning'].every((name) => enquiry?.selectedServices?.some((item) => item.name === name))
  report.cateringStored = enquiry?.cateringRequirements?.includes('Buffet') === true

  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Our Work / Gallery' }).click()
  await page.getByRole('heading', { name: 'Gallery photographs' }).waitFor()
  report.galleryCapacityVisible = /\/ 50 images/.test(await page.locator('.gallery-capacity strong').innerText())
  await page.locator('.gallery-multi-upload input').setInputFiles('public/assets/gallery-weddings.jpg')
  await page.getByText(/1 uploaded/).waitFor()
  await page.getByRole('button', { name: 'Publish changes' }).click()
  await page.getByRole('button', { name: 'Published' }).waitFor()
  const afterUpload = (await jsonFetch('/api/content')).data
  const wedding = afterUpload.gallery.find((item) => item.slug === 'weddings')
  uploadedPath = wedding.images.at(-1)?.url
  report.galleryUploadPersisted = wedding.images.length === originalContent.gallery.find((item) => item.slug === 'weddings').images.length + 1

  await page.goto(`${base}/gallery/weddings`, { waitUntil: 'networkidle' })
  report.galleryRoute = page.url().endsWith('/gallery/weddings') && await page.locator('.masonry-gallery button').count() === wedding.images.filter((item) => item.visible).length
  await page.locator('.masonry-gallery button').first().click()
  report.lightbox = await page.locator('.lightbox').isVisible()
  await page.keyboard.press('Escape')
  report.lightboxClosed = await page.locator('.lightbox').count() === 0

  const overflow = structuredClone(afterUpload)
  overflow.gallery[0].images = Array.from({ length: 51 }, (_, index) => ({ ...overflow.gallery[0].images[0], id: `capacity-${index}` }))
  const capacityResponse = await jsonFetch('/api/admin/content', { method: 'PUT', body: JSON.stringify(overflow) })
  report.capacityServerEnforced = capacityResponse.status === 400 && /50-image limit/.test(capacityResponse.data.error || '')

  const animated = structuredClone(afterUpload)
  animated.testimonials = [
    { id: 'slide-1', name: 'Slide One', eventType: 'Wedding', text: 'First testimonial for timing verification.', image: '', eventDate: '', location: '', featured: true, visible: true },
    { id: 'slide-2', name: 'Slide Two', eventType: 'Corporate event', text: 'Second testimonial for timing verification.', image: '', eventDate: '', location: '', featured: false, visible: true },
    { id: 'slide-3', name: 'Slide Three', eventType: 'Birthday', text: 'Third testimonial for timing verification.', image: '', eventDate: '', location: '', featured: false, visible: true },
  ]
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await jsonFetch('/api/admin/content', { method: 'PUT', body: JSON.stringify(animated) })
  await page.goto(`${base}/`, { waitUntil: 'networkidle' })
  const galleryLinks = await page.locator('.portfolio-set:not([aria-hidden="true"]) .gallery-card').evaluateAll((links) => links.map((link) => link.getAttribute('href')))
  report.galleryLinks = galleryLinks.every((href) => href?.startsWith('/gallery/'))
  const transformBefore = await page.locator('.portfolio-track').evaluate((element) => getComputedStyle(element).transform)
  await page.waitForTimeout(700)
  const transformAfter = await page.locator('.portfolio-track').evaluate((element) => getComputedStyle(element).transform)
  report.portfolioMoves = transformBefore !== transformAfter
  await page.locator('.testimonials').scrollIntoViewIfNeeded()
  const testimonialName = () => page.locator('.testimonial-person > span').evaluate((element) => element.childNodes[0]?.textContent?.trim())
  const first = await testimonialName()
  await page.waitForTimeout(3300)
  const second = await testimonialName()
  report.testimonialAdvances = first !== second
  await page.locator('.testimonial-copy').hover()
  const pausedAt = await testimonialName()
  await page.waitForTimeout(3300)
  report.testimonialPauses = pausedAt === await testimonialName()
  await page.mouse.move(2, 2)
  await page.waitForTimeout(3300)
  report.testimonialResumes = pausedAt !== await testimonialName()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.testimonials').scrollIntoViewIfNeeded()
  const reducedAt = await testimonialName()
  await page.waitForTimeout(3300)
  report.reducedMotionStopsAuto = reducedAt === await testimonialName()
  report.reducedMotionStopsCarousel = await page.locator('.portfolio-track').evaluate((element) => getComputedStyle(element).animationName === 'none')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.reload({ waitUntil: 'networkidle' })
  report.mobileNoOverflow = await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)
  await page.screenshot({ path: 'artifacts/v3/mobile.png', fullPage: true })
} finally {
  if (originalContent?.services) {
    await page.goto(`${base}/admin`, { waitUntil: 'networkidle' }).catch(() => {})
    await jsonFetch('/api/admin/content', { method: 'PUT', body: JSON.stringify(originalContent) }).catch(() => {})
  }
  if (enquiryId) await jsonFetch(`/api/admin/enquiries/${enquiryId}`, { method: 'DELETE' }).catch(() => {})
  if (report.galleryUploadPersisted && /^\/uploads\/[a-zA-Z0-9.-]+$/.test(uploadedPath || '')) await unlink(`public${uploadedPath}`).catch(() => {})
  report.uploadedPath = uploadedPath
  report.browserErrors = browserErrors
  console.log(JSON.stringify(report, null, 2))
  await browser.close()
}
