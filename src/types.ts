export type Statistic = { id: string; value: number; prefix: string; suffix: string; label: string; description?: string; visible: boolean }
export type Service = { id: string; title: string; description: string; icon: string; destination: string; visible: boolean }
export type EventRequirement = { id: string; label: string; visible: boolean }
export type CursorEffect = 'lime-geometric' | 'golden-sparks' | 'crescent-stars' | 'kolam-spark' | 'color-powder' | 'floral-petals' | 'floral-glow' | 'snow-starlight' | 'hearts-petals' | 'golden-rings' | 'friendship-confetti' | 'tricolor-light' | 'tricolor-ribbon' | 'luna-celebration' | 'theme-sparkle'
export type FestivalTheme = {
  id: string; name: string; occasion: string; description: string; heroImage: string; heroVideo: string; bannerImage: string; decorativeImage: string; heroPosition: string; overlayStrength: number;
  heading: string; scriptHeading: string; message: string; primary: string; accent: string; background: string; surface: string; ink: string; deep: string;
  pattern: string; entranceType: string; entranceDuration: number; animationIntensity: number; entranceAnimationEnabled: boolean; cursorEffectEnabled: boolean; cursorEffect: CursorEffect; startAt: string; endAt: string; timezone: string;
  annualRecurring: boolean; priority: number; published: boolean; disabled: boolean; activationMode: string; anniversaryYear: string; anniversaryMessage: string;
}
export type ThemeActivation = { id: string; themeId: string; themeName: string; mode: string; at: string }
export type ThemeSettings = { automaticEnabled: boolean; manualThemeId: string; manualOverrideUntil: string; defaultTimezone: string; cursorEffectsEnabled: boolean; entranceAnimationsEnabled: boolean; effectsVersion: number; recentActivations: ThemeActivation[]; lastResolvedThemeId?: string }
export type ThemeRuntime = { activeThemeId: string; mode: string; serverNow: string; upcoming: { id: string; name: string; startAt: string; timezone: string }[]; conflicts: { first: string; second: string }[]; preview: boolean }
export type BlogStatus = 'draft' | 'scheduled' | 'published' | 'unpublished'
export type BlogPost = {
  id: string; title: string; slug: string; slugHistory: string[]; excerpt: string; content: string;
  featuredImage: string; featuredImageWidth: number; featuredImageHeight: number; imageAlt: string;
  seoTitle: string; metaDescription: string; canonicalUrl: string; author: string; category: string; tags: string[];
  status: BlogStatus; scheduleTimezone: string; scheduledAt: string; publishedAt: string; createdAt: string; updatedAt: string;
  url?: string;
}
export type BlogListResponse = { items: BlogPost[]; page: number; limit: number; total: number; pages: number }
export type GalleryPhoto = { id: string; url: string; width: number; height: number; ratio: number; orientation: string; visible: boolean; featured: boolean }
export type GalleryItem = { id: string; title: string; slug: string; category: string; caption: string; image: string; focalPosition: string; destination: string; featured: boolean; visible: boolean; images: GalleryPhoto[] }
export type Testimonial = { id: string; name: string; eventType: string; text: string; image: string; eventDate: string; location: string; featured: boolean; visible: boolean }
export type NavItem = { id: string; label: string; destination: string; visible: boolean }
export type SectionSetting = { id: string; label: string; visible: boolean }
export type Poster = { id: string; title: string; subtitle: string; text: string; ctaLabel: string; destination: string; category: string; image: string; width?: number; height?: number; ratio?: number; orientation?: string; visible: boolean }
export type SiteContent = {
  branding: { logoWhite: string; logoDark: string; primary: string; deepGreen: string; ink: string; white: string; soft: string; headingFont: string; bodyFont: string; scriptFont: string }
  navigation: { items: NavItem[]; ctaLabel: string; ctaDestination: string }
  sections: SectionSetting[]
  hero: { label: string; heading: string; scriptHeading: string; description: string; primaryLabel: string; primaryDestination: string; secondaryLabel: string; secondaryDestination: string; image: string; focalPosition: string; overlayStrength: number; showStats: boolean }
  statistics: Statistic[]
  servicesSection: { label: string; heading: string; description: string; linkLabel: string; linkDestination: string }
  services: Service[]
  eventRequirements: EventRequirement[]
  themes: FestivalTheme[]
  themeSettings: ThemeSettings
  activeTheme?: FestivalTheme
  themeRuntime?: ThemeRuntime
  about: { label: string; heading: string; scriptPhrase: string; description: string; image: string; focalPosition: string }
  gallerySection: { label: string; heading: string; linkLabel: string; linkDestination: string }
  gallery: GalleryItem[]
  catering: { heading: string; description: string; image: string; features: string[]; buttonLabel: string; buttonDestination: string }
  testimonialsSection: { label: string; heading: string; note: string }
  testimonials: Testimonial[]
  consultation: { label: string; heading: string; description: string; buttonLabel: string; image: string }
  posters: Poster[]
  footer: { tagline: string; description: string; email: string; phone: string; address: string; instagram: string; facebook: string; linkedin: string; copyright: string }
  updatedAt: string
}
export type ServiceSnapshot = { id: string; name: string }
export type RequirementSnapshot = { id: string; name: string }
export type Enquiry = { id: string; name: string; email: string; phone: string; eventType: string; eventDate: string; location: string; guests: number | null; selectedServices: ServiceSnapshot[]; eventRequirements: RequirementSnapshot[]; cateringRequirements: string[]; requirements: string; message: string; status: string; submittedAt: string; updatedAt?: string }
export type HealthCheck = { id: string; checkedAt: string; status: 'Healthy' | 'Degraded' | 'Unavailable'; outcome: 'query_succeeded' | 'query_failed'; durationMs: number; attempts: number; errorCategory: string }
export type HealthSummary = { status: 'Healthy' | 'Degraded' | 'Unavailable' | 'Unknown'; lastSuccessfulCheck: string; lastAttemptedCheck: string; averageDurationMs: number; consecutiveFailures: number; recentChecks: HealthCheck[]; latestErrorCategory: string }
