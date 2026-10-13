import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, ArrowRight, BriefcaseBusiness, CakeSlice, Check, ChefHat, Flower2,
  GlassWater, Heart, Mail, MapPin, Menu, Phone, Quote, Sparkles, UsersRound, X,
} from 'lucide-react'
import { api } from './api'
import CursorEffects from './CursorEffects'
import type { FestivalTheme, SiteContent } from './types'

const icons = { Heart, BriefcaseBusiness, CakeSlice, GlassWater, Flower2, ChefHat, Sparkles, UsersRound } as const
const InstagramIcon = (props: React.SVGProps<SVGSVGElement>) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" /></svg>
const FacebookIcon = (props: React.SVGProps<SVGSVGElement>) => <svg viewBox="0 0 24 24" fill="currentColor" {...props}><path d="M13.7 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5H17V3.6c-.8-.1-1.6-.2-2.4-.2-2.4 0-4.1 1.5-4.1 4.2v2.3H7.8V13h2.7v8h3.2Z" /></svg>
const LinkedinIcon = (props: React.SVGProps<SVGSVGElement>) => <svg viewBox="0 0 24 24" fill="currentColor" {...props}><path d="M5.1 7.8H2V21h3.1V7.8ZM3.6 3A1.8 1.8 0 1 0 3.6 6.6 1.8 1.8 0 0 0 3.6 3ZM21 13.4c0-4-2.1-5.9-5-5.9-2.3 0-3.4 1.3-3.9 2.2V7.8H9V21h3.1v-6.5c0-1.7.3-3.4 2.5-3.4 2.1 0 2.2 2 2.2 3.5V21H20l1-7.6Z" /></svg>

export default function PublicSite({ content }: { content: SiteContent }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [testimonial, setTestimonial] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [enquiryServiceId, setEnquiryServiceId] = useState('')
  const visibleTestimonials = content.testimonials.filter((item) => item.visible)
  const theme = content.activeTheme || content.themes.find((item) => item.id === 'evergreen')
  const openEnquiry = useCallback((serviceId = '') => { setEnquiryServiceId(serviceId); setFormOpen(true) }, [])
  const closeEnquiry = useCallback(() => { setFormOpen(false); setEnquiryServiceId('') }, [])

  useEffect(() => {
    const sentinel = document.querySelector('.scroll-sentinel')
    if (!sentinel) return
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting))
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>('[data-reveal]')
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { (entry.target as HTMLElement).dataset.visible = 'true'; observer.unobserve(entry.target) }
    }), { threshold: .12 })
    targets.forEach((target) => observer.observe(target)); return () => observer.disconnect()
  }, [content])

  const openDestination = useCallback((destination: string) => {
    if (!destination || destination === 'enquiry') openEnquiry()
    else if (destination.startsWith('#')) document.querySelector(destination)?.scrollIntoView({ behavior: 'smooth' })
    else window.location.assign(destination)
  }, [openEnquiry])
  const sectionComponents: Record<string, React.ReactNode> = {
    services: <Services key="services" content={content} onEnquire={openEnquiry} />,
    about: <About key="about" content={content} />,
    gallery: <Gallery key="gallery" content={content} />,
    catering: <Catering key="catering" content={content} onEnquire={() => openEnquiry('service-catering')} />,
    testimonials: visibleTestimonials.length ? <Testimonials key="testimonials" content={content} items={visibleTestimonials} current={testimonial} setCurrent={setTestimonial} /> : null,
    contact: <Consultation key="contact" content={content} onEnquire={() => openEnquiry()} />,
  }

  const themeStyle = { '--luna': theme?.primary || content.branding.primary, '--luna-deep': theme?.deep || content.branding.deepGreen, '--theme-accent': theme?.accent || content.branding.primary, '--theme-background': theme?.background || content.branding.soft, '--theme-surface': theme?.surface || content.branding.white, '--ink': theme?.ink || content.branding.ink, '--white': content.branding.white, '--soft': theme?.background || content.branding.soft, '--serif': `'${content.branding.headingFont}', Georgia, serif`, '--sans': `'${content.branding.bodyFont}', Arial, sans-serif`, '--script': `'${content.branding.scriptFont}', cursive` } as React.CSSProperties
  return <div className="themed-site" data-theme={theme?.id || 'evergreen'} style={themeStyle}>
    {content.themeRuntime?.preview && <aside className="theme-preview-bar" aria-label="Theme preview status"><span>Admin preview</span><strong>{theme?.name}</strong><a href="/admin">Return to theme editor</a></aside>}
    {theme && <CursorEffects effect={theme.cursorEffect || 'theme-sparkle'} enabled={content.themeSettings.cursorEffectsEnabled !== false && theme.cursorEffectEnabled !== false} />}
    <header className={`site-header ${scrolled || menuOpen ? 'is-scrolled' : ''}`}>
      <a href="#home" className="brand" aria-label="Luna Event Planners home"><Logo src={content.branding.logoWhite} /></a>
      <nav className="desktop-nav" aria-label="Primary navigation">{content.navigation.items.filter((item) => item.visible).map((item, index) => <a key={item.id} className={index === 0 ? 'active' : ''} href={item.destination}>{item.label}</a>)}</nav>
      <button className="button button-small desktop-cta" onClick={() => openDestination(content.navigation.ctaDestination)}>{content.navigation.ctaLabel}<ArrowRight size={16} /></button>
      <button className="menu-button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
      <nav className={`mobile-nav ${menuOpen ? 'open' : ''}`} aria-label="Mobile navigation">
        {content.navigation.items.filter((item) => item.visible).map((item) => <a key={item.id} href={item.destination} onClick={() => setMenuOpen(false)}>{item.label}<ArrowRight size={17} /></a>)}
        <button className="button" onClick={() => { setMenuOpen(false); openDestination(content.navigation.ctaDestination) }}>{content.navigation.ctaLabel}<ArrowRight size={17} /></button>
      </nav>
    </header>
    <main>
      <section className="hero" id="home" style={{ backgroundImage: `url('${theme?.heroImage || content.hero.image}')`, backgroundPosition: theme?.heroPosition || content.hero.focalPosition }}>
        {theme?.heroVideo && <video className="theme-hero-video" src={theme.heroVideo} autoPlay muted loop playsInline aria-hidden="true" />}
        <span className="scroll-sentinel" aria-hidden="true" />
        <div className="hero-scrim" style={{ opacity: theme?.overlayStrength ?? content.hero.overlayStrength }} /><div className={`theme-pattern theme-pattern-${theme?.pattern || 'none'}`} aria-hidden="true" /><div className="hero-frame" aria-hidden="true" />
        {theme?.bannerImage && <img className="theme-banner-image" src={theme.bannerImage} alt="" aria-hidden="true" />}
        {theme?.decorativeImage && <img className="theme-decorative-image" src={theme.decorativeImage} alt="" aria-hidden="true" />}
        {theme && <FestivalEntrance key={theme.id} theme={theme} preview={Boolean(content.themeRuntime?.preview)} enabled={content.themeSettings.entranceAnimationsEnabled !== false && theme.entranceAnimationEnabled !== false} />}
        <div className="hero-content">
          <p className="hero-kicker hero-enter">{content.hero.label}</p>
          <h1 className="hero-title hero-enter"><span>{theme?.heading || content.hero.heading}</span><span className="script">{theme?.scriptHeading || content.hero.scriptHeading}</span></h1>
          <p className="hero-copy hero-enter">{theme?.message || content.hero.description}</p>
          <div className="hero-actions hero-enter"><button className="button" onClick={() => openDestination(content.hero.primaryDestination)}>{content.hero.primaryLabel}<ArrowRight size={17} /></button>{content.hero.secondaryLabel && <button className="story-link story-button" onClick={() => openDestination(content.hero.secondaryDestination)}><span className="story-icon"><ArrowRight size={17} /></span>{content.hero.secondaryLabel}</button>}</div>
          {content.hero.showStats && <div className="hero-pagination hero-enter" aria-label="Featured event slide 1 of 3"><span>01</span><i aria-hidden="true" /><span>03</span></div>}
        </div>
      </section>
      {content.sections.filter((section) => section.visible).map((section) => sectionComponents[section.id])}
    </main>
    <Footer content={content} onEnquire={openEnquiry} />
    {formOpen && <EnquiryModal services={content.services.filter((item) => item.visible)} requirements={content.eventRequirements.filter((item) => item.visible)} initialServiceId={enquiryServiceId} onClose={closeEnquiry} />}
  </div>
}

const entranceTypes = new Set(['gold-sparks', 'crescent', 'kolam', 'color-cloud', 'petal-mandala', 'sunrise', 'snowfall', 'rose-petals', 'rings', 'connected-ribbons', 'tricolor-ribbon', 'tricolor-light', 'lime-confetti', 'light-sweep'])

function FestivalEntrance({ theme, preview, enabled }: { theme: FestivalTheme; preview: boolean; enabled: boolean }) {
  const previewToken = new URLSearchParams(window.location.search).get('animation') || ''
  const lifecycleKey = `${theme.id}:${preview ? previewToken || 'preview' : 'live'}`
  const [visible, setVisible] = useState(false)
  const overlayRef = useRef<HTMLDivElement>(null)
  const entranceType = entranceTypes.has(theme.entranceType) ? theme.entranceType : 'light-sweep'
  const duration = Math.max(700, Math.min(2400, theme.entranceDuration || 1600))
  useEffect(() => {
    if (!enabled || theme.entranceType === 'none' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setVisible(false); return }
    setVisible(false)
    const frame = window.requestAnimationFrame(() => setVisible(true))
    return () => window.cancelAnimationFrame(frame)
  }, [enabled, lifecycleKey, theme.entranceType])
  useEffect(() => {
    if (!visible) return
    const overlay = overlayRef.current
    const finish = (event: AnimationEvent) => { if (event.target === overlay && event.animationName === 'entranceFade') setVisible(false) }
    overlay?.addEventListener('animationend', finish)
    const fallback = window.setTimeout(() => setVisible(false), duration + 300)
    return () => { overlay?.removeEventListener('animationend', finish); window.clearTimeout(fallback) }
  }, [duration, lifecycleKey, visible])
  if (!visible) return null
  const count = 8 + Math.max(1, Math.min(3, Number(theme.animationIntensity || 2))) * 4
  return <div ref={overlayRef} className={`festival-entrance entrance-${entranceType}`} data-entrance-effect={entranceType} data-entrance-lifecycle={lifecycleKey} style={{ '--entrance-duration': `${duration}ms` } as React.CSSProperties} aria-hidden="true">{Array.from({ length: count }, (_, index) => <i key={index} style={{ '--i': index, '--x': `${8 + (index * 47) % 88}%`, '--y': `${10 + (index * 31) % 76}%` } as React.CSSProperties} />)}<b /></div>
}

export function Logo({ src }: { src: string }) { return <img className="logo" src={src} alt="Luna Event Planners" /> }
function Stats({ items, className }: { items: SiteContent['statistics']; className: string }) { return <div className={className}>{items.map((stat) => <div key={stat.id}><strong>{stat.prefix}{stat.value}{stat.suffix}</strong><span>{stat.label}</span></div>)}</div> }
function ArrowLink({ children, destination, onEnquire }: { children: React.ReactNode; destination: string; onEnquire?: () => void }) { return destination === 'enquiry' ? <button className="text-link link-button" onClick={onEnquire}>{children}<ArrowRight size={15} /></button> : <a className="text-link" href={destination}>{children}<ArrowRight size={15} /></a> }

const normalizedServiceName = (value: string) => value.toLowerCase().replace(/^(service|gallery)-/, '').replace(/[^a-z0-9]+/g, '')
function serviceDestination(service: SiteContent['services'][number], content: SiteContent) {
  const configured = service.destination?.trim()
  if (configured && !['#contact', '#services', 'enquiry'].includes(configured)) return { href: configured, enquiry: false }
  const serviceKeys = [service.id, service.title].map(normalizedServiceName)
  const gallery = content.gallery.find((item) => item.visible && [item.id, item.title, item.category, item.slug].map(normalizedServiceName).some((key) => serviceKeys.includes(key)))
  if (gallery) return { href: gallery.destination || `/gallery/${gallery.slug}`, enquiry: false }
  return { href: '', enquiry: true }
}
function ServiceAction({ service, content, onEnquire }: { service: SiteContent['services'][number]; content: SiteContent; onEnquire: (serviceId: string) => void }) {
  const Icon = icons[service.icon as keyof typeof icons] || Sparkles
  const destination = serviceDestination(service, content)
  const children = <><div className="service-icon"><Icon size={28} strokeWidth={1.55} /></div><h3>{service.title}</h3><p>{service.description}</p></>
  if (destination.enquiry) return <button className="service-item" onClick={() => onEnquire(service.id)}>{children}</button>
  return <a className="service-item" href={destination.href} aria-label={`Explore ${service.title}`}>{children}</a>
}
function Services({ content, onEnquire }: { content: SiteContent; onEnquire: (serviceId: string) => void }) {
  return <section className="services section" id="services"><div className="container" data-reveal><div className="section-intro"><div><p className="eyebrow">{content.servicesSection.label}</p><h2>{content.servicesSection.heading}</h2></div><p className="intro-copy">{content.servicesSection.description}</p><ArrowLink destination={content.servicesSection.linkDestination}>{content.servicesSection.linkLabel}</ArrowLink></div><div className="service-list">{content.services.filter((item) => item.visible).map((service) => <ServiceAction key={service.id} service={service} content={content} onEnquire={onEnquire} />)}</div></div></section>
}
function About({ content }: { content: SiteContent }) { return <section className="about" id="about"><div className="about-image" role="img" aria-label="Styled event venue" style={{ backgroundImage: `url('${content.about.image}')`, backgroundPosition: content.about.focalPosition }} data-reveal /><div className="about-content" data-reveal><p className="eyebrow">{content.about.label}</p><h2>{content.about.heading} <span className="script">{content.about.scriptPhrase}</span></h2><p>{content.about.description}</p><Stats items={content.statistics.filter((item) => item.visible)} className="about-stats" /></div></section> }
function Gallery({ content }: { content: SiteContent }) {
  const categories = content.gallery.filter((item) => item.visible)
  const categoryPhotos = categories.map((category) => ({ category, photos: (category.images || []).filter((photo) => photo.visible) }))
  const slides: { category: SiteContent['gallery'][number]; url: string; id: string; ratio: number; orientation: string }[] = []
  const depth = Math.max(1, ...categoryPhotos.map((item) => item.photos.length))
  for (let index = 0; index < depth; index += 1) categoryPhotos.forEach(({ category, photos }) => { const photo = photos[index]; if (photo) slides.push({ category, url: photo.url, id: photo.id, ratio: photo.ratio || 1.5, orientation: photo.orientation || 'Landscape' }) })
  if (!slides.length) categories.forEach((category) => category.image && slides.push({ category, url: category.image, id: `${category.id}-fallback`, ratio: 1.5, orientation: 'Landscape' }))
  const set = (duplicate = false) => <div className="portfolio-set" aria-hidden={duplicate || undefined}>{slides.map((slide) => <a className={`gallery-card portfolio-${slide.orientation.toLowerCase()}`} href={`/gallery/${slide.category.slug}`} key={`${duplicate ? 'copy-' : ''}${slide.id}`} tabIndex={duplicate ? -1 : undefined} style={{ '--photo-ratio': Math.min(2.05, Math.max(.68, slide.ratio)) } as React.CSSProperties}><img src={slide.url} alt={duplicate ? '' : `${slide.category.title} event`} style={{ objectPosition: slide.category.focalPosition }} loading="lazy" /><span>{slide.category.title}<ArrowRight size={18} /></span></a>)}</div>
  return <section className="gallery section" id="gallery"><div className="gallery-heading container" data-reveal><div><p className="eyebrow">{content.gallerySection.label}</p><h2>{content.gallerySection.heading}</h2></div><ArrowLink destination={content.gallerySection.linkDestination}>{content.gallerySection.linkLabel}</ArrowLink></div>{slides.length ? <div className="portfolio-viewport" data-reveal><div className="portfolio-track">{set()}{set(true)}</div></div> : <div className="container gallery-empty-home">Gallery photographs will appear here.</div>}</section>
}
function Catering({ content, onEnquire }: { content: SiteContent; onEnquire: () => void }) { const item = content.catering; return <section className="catering section"><div className="container catering-grid" data-reveal><div className="catering-image"><img src={item.image} alt="Professionally arranged catering buffet" loading="lazy" /></div><div className="catering-copy"><span className="catering-mark"><ChefHat size={28} /></span><h2>{item.heading}</h2><p>{item.description}</p><ul>{item.features.filter(Boolean).map((feature) => <li key={feature}><Check size={17} />{feature}</li>)}</ul><button className="button button-dark" onClick={onEnquire}>{item.buttonLabel}<ArrowRight size={17} /></button></div></div></section> }
function Testimonials({ content, items, current, setCurrent }: { content: SiteContent; items: SiteContent['testimonials']; current: number; setCurrent: (value: number) => void }) {
  const index = current % items.length
  const sectionRef = useRef<HTMLElement>(null)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(true)
  const [pageVisible, setPageVisible] = useState(!document.hidden)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const change = (value: number) => setCurrent((value + items.length) % items.length)
  useEffect(() => { const media = window.matchMedia('(prefers-reduced-motion: reduce)'); const update = () => setReducedMotion(media.matches); media.addEventListener('change', update); return () => media.removeEventListener('change', update) }, [])
  useEffect(() => { const update = () => setPageVisible(!document.hidden); document.addEventListener('visibilitychange', update); return () => document.removeEventListener('visibilitychange', update) }, [])
  useEffect(() => { if (!sectionRef.current) return; const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: .3 }); observer.observe(sectionRef.current); return () => observer.disconnect() }, [])
  useEffect(() => { if (items.length < 2 || paused || !visible || !pageVisible || reducedMotion) return; const timer = window.setTimeout(() => change(index + 1), 3000); return () => window.clearTimeout(timer) }, [index, items.length, paused, visible, pageVisible, reducedMotion])
  const item = items[index]
  return <section className="testimonials" id="testimonials" ref={sectionRef}><div className="container testimonial-layout" data-reveal><div><p className="eyebrow eyebrow-light">{content.testimonialsSection.label}</p><h2>{content.testimonialsSection.heading}</h2>{content.testimonialsSection.note && <p className="sample-note">{content.testimonialsSection.note}</p>}</div><div className="testimonial-copy" aria-live="polite" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setPaused(false) }}><Quote className="quote" size={42} fill="currentColor" /><div className="testimonial-slide" key={item.id}><blockquote>{item.text}</blockquote><div className="testimonial-person">{item.image && <img src={item.image} alt="" />}<span>{item.name}<small>{item.eventType}</small></span></div></div>{items.length > 1 && <div className="slider-controls"><button aria-label="Previous testimonial" onClick={() => change(index - 1)}><ArrowLeft /></button><div className="slider-dots">{items.map((entry, itemIndex) => <button key={entry.id} aria-label={`Show testimonial ${itemIndex + 1}`} aria-current={index === itemIndex} onClick={() => setCurrent(itemIndex)} />)}</div><button className="next" aria-label="Next testimonial" onClick={() => change(index + 1)}><ArrowRight /></button></div>}</div></div></section>
}
function Consultation({ content, onEnquire }: { content: SiteContent; onEnquire: () => void }) { const item = content.consultation; return <section className="consultation" id="contact"><div className="consultation-image" style={{ backgroundImage: `linear-gradient(90deg, var(--soft), transparent 42%), url('${item.image}')` }} /><div className="container consultation-content" data-reveal><div><p className="eyebrow">{item.label}</p><h2>{item.heading}</h2></div><div><p>{item.description}</p><button className="button" onClick={onEnquire}>{item.buttonLabel}<ArrowRight size={17} /></button></div></div></section> }

function safeSocialUrl(value: string) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : '' } catch { return '' }
}
export function Footer({ content, onEnquire }: { content: SiteContent; onEnquire: (serviceId?: string) => void }) {
  const f = content.footer
  const socialLinks = [
    { label: 'Instagram', href: safeSocialUrl(f.instagram), Icon: InstagramIcon, className: 'instagram' },
    { label: 'Facebook', href: safeSocialUrl(f.facebook), Icon: FacebookIcon, className: 'facebook' },
    { label: 'LinkedIn', href: safeSocialUrl(f.linkedin), Icon: LinkedinIcon, className: 'linkedin' },
  ]
  return <footer className="footer"><div className="container footer-grid"><div className="footer-brand"><Logo src={content.branding.logoWhite} /><p>{f.tagline}</p><button className="button button-small" onClick={() => onEnquire()}>{content.navigation.ctaLabel}<ArrowRight size={16} /></button></div><div><h3>Quick links</h3>{content.navigation.items.filter((item) => item.visible).map((item) => <a key={item.id} href={item.destination}>{item.label}</a>)}</div><div className="footer-contact"><h3>Contact</h3>{f.email ? <a href={`mailto:${f.email}`}><Mail size={15} />{f.email}</a> : <p><Mail size={15} />Email not configured</p>}{f.phone ? <a href={`tel:${f.phone}`}><Phone size={15} />{f.phone}</a> : <p><Phone size={15} />Phone not configured</p>}{f.address ? <p><MapPin size={15} />{f.address}</p> : <p><MapPin size={15} />Location not configured</p>}<div className="socials" aria-label="Luna Event Planners on social media">{socialLinks.map(({ label, href, Icon, className }) => href ? <a className={className} key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={`Visit Luna Event Planners on ${label}`}><Icon aria-hidden="true" /></a> : <span className={className} key={label} aria-label={`${label} link not configured`} aria-disabled="true" title={`${label} link not configured`}><Icon aria-hidden="true" /></span>)}</div></div></div><div className="container footer-bottom"><div className="footer-legal"><span>{f.copyright}</span><a className="footer-credit" href="https://dawnexus.in/" target="_blank" rel="noopener noreferrer">Website by Dawnexus</a></div></div></footer>
}

type EnquiryFields = { name: string; email: string; phone: string; eventDate: string; guests: string; location: string; requirements: string; message: string }
const emptyEnquiry: EnquiryFields = { name: '', email: '', phone: '', eventDate: '', guests: '', location: '', requirements: '', message: '' }

function EnquiryModal({ services, requirements, initialServiceId, onClose }: { services: SiteContent['services']; requirements: SiteContent['eventRequirements']; initialServiceId?: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const [fields, setFields] = useState<EnquiryFields>(emptyEnquiry)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof EnquiryFields | 'services' | 'eventRequirements', string>>>({})
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [selected, setSelected] = useState<string[]>(() => initialServiceId && services.some((service) => service.id === initialServiceId) ? [initialServiceId] : [])
  const [selectedRequirements, setSelectedRequirements] = useState<string[]>([])
  const [catering, setCatering] = useState<string[]>([])
  const requirementIds = requirements.map((requirement) => requirement.id)
  const allRequirementsSelected = requirementIds.length > 0 && requirementIds.every((id) => selectedRequirements.includes(id))
  const cateringSelected = services.some((service) => selected.includes(service.id) && /cater|food/i.test(`${service.id} ${service.title}`))
  const toggle = (value: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => setter((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])
  const setField = (name: keyof EnquiryFields, value: string) => { setFields((current) => ({ ...current, [name]: value })); setFieldErrors((current) => ({ ...current, [name]: '' })) }
  const validateField = (name: keyof EnquiryFields, value = fields[name]) => {
    let message = ''
    if (name === 'name' && value.trim().length < 2) message = 'Enter your full name.'
    if (name === 'email' && !/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(value.trim())) message = 'Enter a valid email address.'
    if (name === 'phone' && !/^\+?[0-9][0-9\s().-]{5,22}[0-9]$/.test(value.trim())) message = 'Enter a valid phone number, including the country code if needed.'
    setFieldErrors((current) => ({ ...current, [name]: message }))
    return !message
  }
  useEffect(() => { closeRef.current = onClose }, [onClose])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current()
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button,input,select,textarea')].filter((element) => !element.hasAttribute('disabled'))
        const first = focusable[0], last = focusable.at(-1)
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }
    document.body.classList.add('modal-open')
    document.addEventListener('keydown', onKey)
    dialogRef.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus()
    return () => { document.body.classList.remove('modal-open'); document.removeEventListener('keydown', onKey) }
  }, [])
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setStatus('')
    const validFields = (['name', 'email', 'phone'] as (keyof EnquiryFields)[]).map((name) => validateField(name))
    const selectionErrors = { services: selected.length ? '' : 'Select at least one service.', eventRequirements: selectedRequirements.length ? '' : 'Select at least one event requirement.' }
    setFieldErrors((current) => ({ ...current, ...selectionErrors }))
    if (validFields.includes(false) || selectionErrors.services || selectionErrors.eventRequirements) return
    setSubmitting(true)
    try {
      const result = await api.submitEnquiry({ ...fields, selectedServiceIds: selected, selectedRequirementIds: selectedRequirements, cateringRequirements: cateringSelected ? catering : [] })
      setStatus(result.message); setSent(true)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the enquiry.') } finally { setSubmitting(false) }
  }
  const cateringOptions = ['Buffet', 'Plated meals', 'Snacks and refreshments', 'Desserts', 'Customized menu', 'Other catering requirements']
  const input = (name: keyof EnquiryFields) => ({ value: fields[name], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setField(name, event.target.value), onBlur: () => validateField(name), 'aria-invalid': Boolean(fieldErrors[name]), 'aria-describedby': fieldErrors[name] ? `${name}-error` : undefined })
  const fieldError = (name: keyof EnquiryFields) => <small className={`field-error field-error-slot ${fieldErrors[name] ? '' : 'empty'}`} id={`${name}-error`} aria-live="polite">{fieldErrors[name] || '\u00a0'}</small>
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="enquiry-title" ref={dialogRef}><button className="modal-close" aria-label="Close enquiry form" onClick={onClose}><X /></button>{sent ? <div className="success-state"><span><Check /></span><p className="eyebrow">Enquiry saved</p><h2 id="enquiry-title">Thank you for getting in touch.</h2><p>{status}</p><button className="button" onClick={onClose}>Close</button></div> : <><p className="eyebrow">Tell us about your event</p><h2 id="enquiry-title">Let's create something memorable.</h2><form onSubmit={submit} noValidate><div className="form-row"><label>Full name<input name="name" autoComplete="name" {...input('name')} />{fieldError('name')}</label><label>Email address<input type="email" name="email" autoComplete="email" {...input('email')} />{fieldError('email')}</label></div><label>Phone number<input type="tel" name="phone" inputMode="tel" autoComplete="tel" maxLength={24} {...input('phone')} />{fieldError('phone')}</label><fieldset className="service-selector"><legend>Services required <span>Choose one or more</span></legend><div>{services.map((service) => <button type="button" key={service.id} aria-pressed={selected.includes(service.id)} onClick={() => { toggle(service.id, setSelected); setFieldErrors((current) => ({ ...current, services: '' })) }}>{selected.includes(service.id) && <Check />}{service.title}</button>)}</div>{fieldErrors.services && <small className="field-error">{fieldErrors.services}</small>}</fieldset><fieldset className="service-selector requirement-selector"><legend>Event requirements <span>Choose what you need</span></legend><div>{requirements.map((requirement) => <button type="button" key={requirement.id} aria-pressed={selectedRequirements.includes(requirement.id)} onClick={() => { toggle(requirement.id, setSelectedRequirements); setFieldErrors((current) => ({ ...current, eventRequirements: '' })) }}>{selectedRequirements.includes(requirement.id) && <Check />}{requirement.label}</button>)}<button type="button" className="select-all" aria-pressed={allRequirementsSelected} onClick={() => { setSelectedRequirements(allRequirementsSelected ? [] : requirementIds); setFieldErrors((current) => ({ ...current, eventRequirements: '' })) }}>{allRequirementsSelected && <Check />}All of the Above</button></div>{fieldErrors.eventRequirements && <small className="field-error">{fieldErrors.eventRequirements}</small>}</fieldset>{cateringSelected && <fieldset className="service-selector catering-selector"><legend>Catering preferences <span>Optional</span></legend><div>{cateringOptions.map((option) => <button type="button" key={option} aria-pressed={catering.includes(option)} onClick={() => toggle(option, setCatering)}>{catering.includes(option) && <Check />}{option}</button>)}</div></fieldset>}<div className="form-row"><label>Event date, if known<input type="date" name="eventDate" {...input('eventDate')} /></label><label>Approximate guests<input type="number" min="1" max="10000" name="guests" {...input('guests')} /></label></div><label>Event location<input name="location" autoComplete="address-level2" {...input('location')} /></label><label>Event notes <span className="optional-label">Optional</span><textarea name="requirements" rows={3} {...input('requirements')} /></label><label>Additional message <span className="optional-label">Optional</span><textarea name="message" rows={3} {...input('message')} /></label><button className="button" type="submit" disabled={submitting}>{submitting ? 'Saving...' : 'Send Inquiry'}<ArrowRight size={17} /></button>{error && <p className="form-error" role="alert">{error}</p>}</form></>}</div></div>
}
