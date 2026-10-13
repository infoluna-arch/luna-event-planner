const theme = (id, name, occasion, values) => ({
  id, name, occasion, description: '', heroImage: '', heroVideo: '', bannerImage: '', decorativeImage: '', heroPosition: 'center center', overlayStrength: .68,
  heading: 'Celebrate', scriptHeading: 'Beautiful Moments', message: 'Thoughtful planning for a celebration shaped around you.',
  primary: '#93E143', accent: '#D8B15B', background: '#F8F7F2', surface: '#FFFFFF', ink: '#111111', deep: '#24351B',
  pattern: 'none', entranceType: 'light-sweep', entranceDuration: 1600, animationIntensity: 2, entranceAnimationEnabled: true,
  cursorEffectEnabled: true, cursorEffect: 'theme-sparkle',
  startAt: '', endAt: '', timezone: 'Asia/Kolkata', annualRecurring: false, priority: 10,
  published: false, disabled: false, activationMode: 'scheduled', anniversaryYear: '', anniversaryMessage: '',
  ...values,
})

export const defaultThemes = [
  theme('evergreen', 'Evergreen Luxury', 'Default', { heroImage: '/assets/hero-event.jpg', heroPosition: 'center 58%', overlayStrength: .7, heading: 'We Create', scriptHeading: 'You Celebrate', message: 'At Luna Event Planners, we create meaningful experiences that turn your special moments into unforgettable memories.', accent: '#93E143', entranceType: 'light-sweep', entranceDuration: 1350, cursorEffect: 'lime-geometric', priority: 0, published: true, activationMode: 'default' }),
  theme('diwali', 'Diwali', 'Festival of Lights', { heroImage: '/assets/themes/diwali.webp', heading: 'Light Up', scriptHeading: 'Your Celebrations', message: 'Luminous gatherings designed with warmth, detail and unforgettable festive atmosphere.', primary: '#F5B52C', accent: '#FFCB5C', background: '#FFF8E8', deep: '#3A2207', pattern: 'diya', entranceType: 'gold-sparks', cursorEffect: 'golden-sparks', priority: 80 }),
  theme('ramadan', 'Ramadan / Eid', 'Ramadan and Eid', { heroImage: '/assets/themes/ramadan.webp', heading: 'Blessed', scriptHeading: 'Gatherings', message: 'Refined Iftar evenings and meaningful celebrations, thoughtfully planned for togetherness.', primary: '#D7B55A', accent: '#F4DE9D', background: '#F5F7ED', deep: '#073E2D', pattern: 'geometry', entranceType: 'crescent', cursorEffect: 'crescent-stars', priority: 80 }),
  theme('pongal', 'Pongal', 'Pongal', { heroImage: '/assets/themes/pongal.webp', heading: 'Celebrate', scriptHeading: 'New Beginnings', message: 'Rooted in tradition, styled with warmth and created for a joyful harvest celebration.', primary: '#E6A629', accent: '#D76534', background: '#FFF6DF', deep: '#61311F', pattern: 'kolam', entranceType: 'kolam', cursorEffect: 'kolam-spark', priority: 70 }),
  theme('holi', 'Holi', 'Holi', { heroImage: '/assets/themes/holi.webp', heading: 'Add Colors', scriptHeading: 'to Your Celebrations', message: 'A vivid celebration campaign balanced with polished planning and joyful creative detail.', primary: '#F246A5', accent: '#FFB13B', background: '#FFF1F7', deep: '#681044', pattern: 'powder', entranceType: 'color-cloud', cursorEffect: 'color-powder', priority: 75 }),
  theme('onam', 'Onam', 'Onam', { heroImage: '/assets/themes/onam.webp', heading: 'Celebrate', scriptHeading: 'Tradition Together', message: 'Elegant Onam gatherings inspired by flowers, hospitality and Kerala’s celebratory spirit.', primary: '#D6B23E', accent: '#88C94A', background: '#F7F8E9', deep: '#174C24', pattern: 'pookalam', entranceType: 'petal-mandala', cursorEffect: 'floral-petals', priority: 70 }),
  theme('tamil-new-year', 'Tamil New Year', 'Puthandu', { heroImage: '/assets/themes/tamil-new-year.webp', heading: 'Welcome', scriptHeading: 'New Beginnings', message: 'Fresh beginnings brought to life with thoughtful South Indian celebration styling.', primary: '#E4B72F', accent: '#84B83E', background: '#FFF9E7', deep: '#4A4C17', pattern: 'mango-leaf', entranceType: 'sunrise', cursorEffect: 'floral-glow', priority: 70 }),
  theme('christmas', 'Christmas', 'Christmas', { heroImage: '/assets/themes/christmas.webp', heading: 'Make Every', scriptHeading: 'Moment Magical', message: 'Warm lights, refined details and seamless planning for memorable Christmas gatherings.', primary: '#D7B55A', accent: '#B62039', background: '#F9F5EF', deep: '#183D28', pattern: 'stars', entranceType: 'snowfall', cursorEffect: 'snow-starlight', priority: 75 }),
  theme('valentines', "Valentine's Day", "Valentine's Day", { heroImage: '/assets/themes/valentines.webp', heading: 'Celebrate', scriptHeading: 'Love & Togetherness', message: 'Romantic settings shaped with candlelight, florals and attentive celebration planning.', primary: '#E77292', accent: '#D5AA70', background: '#FFF4F5', deep: '#5B172B', pattern: 'petals', entranceType: 'rose-petals', cursorEffect: 'hearts-petals', priority: 65 }),
  theme('wedding-season', 'Wedding Season', 'Wedding Season', { heroImage: '/assets/themes/wedding-season.webp', heading: 'A Season for', scriptHeading: 'Beautiful Beginnings', message: 'Luxury wedding experiences composed with graceful details and effortless hospitality.', primary: '#C9A65B', accent: '#E6D2A8', background: '#FBF8F0', deep: '#44341E', pattern: 'rings', entranceType: 'rings', cursorEffect: 'golden-rings', priority: 60 }),
  theme('friendship-day', 'Friendship Day', 'Friendship Day', { heroImage: '/assets/themes/friendship-day.webp', heading: 'Celebrate', scriptHeading: 'Friendship Together', message: 'Joyful gatherings, shared tables and thoughtful details designed for your favorite people.', primary: '#F0B43E', accent: '#EB765B', background: '#F6FAF5', deep: '#18504D', pattern: 'ribbons', entranceType: 'connected-ribbons', cursorEffect: 'friendship-confetti', priority: 55 }),
  theme('republic-day', 'Republic Day', 'Republic Day', { heroImage: '/assets/themes/republic-day.webp', heading: 'Proud', scriptHeading: 'Celebrations', message: 'Dignified national celebrations planned with care, respect and polished event execution.', primary: '#F49B36', accent: '#188A4B', background: '#F8FAF5', deep: '#143859', pattern: 'chakra', entranceType: 'tricolor-ribbon', cursorEffect: 'tricolor-light', priority: 90 }),
  theme('independence-day', 'Independence Day', 'Independence Day', { heroImage: '/assets/themes/independence-day.webp', heading: 'Celebrate', scriptHeading: 'Freedom Together', message: 'Respectful, elegant celebrations shaped around India’s spirit of unity and independence.', primary: '#FF9933', accent: '#138808', background: '#F8FAF5', deep: '#123A55', pattern: 'tricolor', entranceType: 'tricolor-light', cursorEffect: 'tricolor-ribbon', priority: 90 }),
  theme('anniversary', 'Luna Anniversary', 'Luna Event Planners Anniversary', { heroImage: '/assets/themes/anniversary.webp', heading: 'Celebrating', scriptHeading: 'Our Journey', message: 'A signature Luna celebration honoring the moments, people and stories that brought us here.', primary: '#93E143', accent: '#D8D8D1', background: '#F7F7F2', deep: '#1E2B19', pattern: 'squares', entranceType: 'lime-confetti', cursorEffect: 'luna-celebration', priority: 85, anniversaryMessage: 'Celebrating another year of unforgettable moments.' }),
]

export const defaultThemeSettings = {
  automaticEnabled: true,
  cursorEffectsEnabled: true,
  entranceAnimationsEnabled: true,
  effectsVersion: 1,
  manualThemeId: '',
  manualOverrideUntil: '',
  defaultTimezone: 'Asia/Kolkata',
  recentActivations: [],
}

