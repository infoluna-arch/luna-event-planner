import { defaultThemeSettings } from './themes.mjs'

export function zonedKey(date, timezone = 'Asia/Kolkata') {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date)
    const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
    return `${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}`
  } catch {
    return date.toISOString().slice(0, 16)
  }
}

export function scheduleWindow(theme, now = new Date()) {
  if (!theme.startAt || !theme.endAt) return null
  const current = zonedKey(now, theme.timezone || 'Asia/Kolkata')
  if (!theme.annualRecurring) return { current, start: theme.startAt.slice(0, 16), end: theme.endAt.slice(0, 16) }
  const year = current.slice(0, 4)
  let start = `${year}${theme.startAt.slice(4, 16)}`
  let end = `${year}${theme.endAt.slice(4, 16)}`
  if (end < start) {
    if (current < end) start = `${Number(year) - 1}${theme.startAt.slice(4, 16)}`
    else end = `${Number(year) + 1}${theme.endAt.slice(4, 16)}`
  }
  return { current, start, end }
}

export function manualOverrideActive(settings, now = new Date()) {
  if (!settings.manualThemeId) return false
  if (settings.manualOverrideUntil) {
    const current = zonedKey(now, settings.defaultTimezone || 'Asia/Kolkata')
    return current < settings.manualOverrideUntil.slice(0, 16)
  }
  return settings.automaticEnabled === false
}

export function resolveTheme(content, now = new Date(), previewId = '') {
  const themes = content.themes || []
  const evergreen = themes.find((item) => item.id === 'evergreen') || themes[0]
  if (previewId) return { theme: themes.find((item) => item.id === previewId) || evergreen, mode: 'preview' }

  const settings = { ...defaultThemeSettings, ...(content.themeSettings || {}) }
  const overrideActive = manualOverrideActive(settings, now)
  const manual = overrideActive
    ? themes.find((item) => item.id === settings.manualThemeId && item.published && !item.disabled)
    : null
  if (manual) return { theme: manual, mode: 'manual' }

  // A timed manual override automatically hands control back to the scheduler
  // after it expires, even if Activate now temporarily disabled automatic mode.
  const automaticActive = settings.automaticEnabled || Boolean(settings.manualOverrideUntil && !overrideActive)
  if (automaticActive) {
    const eligible = themes.filter((item) => {
      if (item.id === 'evergreen' || item.activationMode !== 'scheduled' || !item.published || item.disabled) return false
      const window = scheduleWindow(item, now)
      // Schedule windows are half-open: the end belongs to the next theme.
      return window && window.current >= window.start && window.current < window.end
    }).sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0) || String(b.startAt).localeCompare(String(a.startAt)) || String(a.id).localeCompare(String(b.id)))
    if (eligible[0]) return { theme: eligible[0], mode: 'scheduled' }
  }
  return { theme: evergreen, mode: 'fallback' }
}

export function themeRuntime(content, resolved, now, preview = false) {
  const upcoming = (content.themes || []).filter((item) => {
    if (item.id === 'evergreen' || item.activationMode !== 'scheduled' || !item.published || item.disabled) return false
    const window = scheduleWindow(item, now)
    return window && window.start > window.current
  }).sort((a, b) => String(a.startAt).localeCompare(String(b.startAt))).slice(0, 6).map((item) => ({ id: item.id, name: item.name, startAt: item.startAt, timezone: item.timezone }))

  const scheduled = (content.themes || []).filter((item) => item.id !== 'evergreen' && item.activationMode === 'scheduled' && item.published && !item.disabled && item.startAt && item.endAt && !item.annualRecurring)
  const conflicts = []
  for (let index = 0; index < scheduled.length; index += 1) {
    for (let next = index + 1; next < scheduled.length; next += 1) {
      const first = scheduled[index]
      const second = scheduled[next]
      // Adjacent windows (end === start) are intentional and do not conflict.
      if (first.timezone === second.timezone && first.startAt < second.endAt && second.startAt < first.endAt) {
        conflicts.push({ first: first.name, second: second.name })
      }
    }
  }
  return { activeThemeId: resolved.theme?.id || 'evergreen', mode: resolved.mode, serverNow: now.toISOString(), upcoming, conflicts, preview }
}

export function validateThemeSchedules(content) {
  for (const theme of content.themes || []) {
    if (theme.id === 'evergreen' || theme.activationMode !== 'scheduled') continue
    if (!theme.startAt && !theme.endAt) continue
    if (!theme.startAt || !theme.endAt) return `${theme.name} needs both a start and end date before it can be scheduled.`
    if (theme.startAt.slice(0, 16) >= theme.endAt.slice(0, 16) && !theme.annualRecurring) {
      return `${theme.name}'s end time must be later than its start time.`
    }
    try { new Intl.DateTimeFormat('en', { timeZone: theme.timezone || 'Asia/Kolkata' }).format() }
    catch { return `${theme.name} has an invalid time zone.` }
  }
  return ''
}
