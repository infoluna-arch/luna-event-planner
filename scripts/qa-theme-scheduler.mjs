import assert from 'node:assert/strict'
import { resolveTheme, themeRuntime, validateThemeSchedules } from '../server/theme-scheduler.mjs'

const evergreen = { id: 'evergreen', name: 'Evergreen', published: true, disabled: false, activationMode: 'default' }
const first = { id: 'diwali', name: 'Diwali', published: true, disabled: false, activationMode: 'scheduled', startAt: '2026-10-13T10:00', endAt: '2026-10-13T11:00', timezone: 'Asia/Kolkata', annualRecurring: false, priority: 80 }
const second = { id: 'holi', name: 'Holi', published: true, disabled: false, activationMode: 'scheduled', startAt: '2026-10-13T11:00', endAt: '2026-10-13T12:00', timezone: 'Asia/Kolkata', annualRecurring: false, priority: 70 }
const content = {
  themes: [evergreen, first, second],
  themeSettings: { automaticEnabled: true, manualThemeId: 'evergreen', manualOverrideUntil: '', defaultTimezone: 'Asia/Kolkata' },
}

assert.equal(resolveTheme(content, new Date('2026-10-13T04:45:00Z')).theme.id, 'diwali', '10:15 IST should resolve the first hourly theme')
assert.equal(resolveTheme(content, new Date('2026-10-13T05:30:00Z')).theme.id, 'holi', '11:00 IST should resolve the next theme, not overlap the previous one')
assert.equal(resolveTheme(content, new Date('2026-10-13T06:30:00Z')).theme.id, 'evergreen', '12:00 IST should return to Evergreen')

const manual = { ...content, themeSettings: { ...content.themeSettings, automaticEnabled: false, manualThemeId: 'diwali' } }
assert.equal(resolveTheme(manual, new Date('2026-10-13T06:30:00Z')).theme.id, 'diwali', 'manual mode should override the schedule')

const expiring = { ...manual, themeSettings: { ...manual.themeSettings, manualOverrideUntil: '2026-10-13T10:30' } }
assert.equal(resolveTheme(expiring, new Date('2026-10-13T04:45:00Z')).mode, 'manual', 'manual override should remain active before its local end time')
assert.equal(resolveTheme(expiring, new Date('2026-10-13T05:30:00Z')).theme.id, 'holi', 'an expired timed override should return control to the schedule')

const resolved = resolveTheme(content, new Date('2026-10-13T04:00:00Z'))
assert.equal(themeRuntime(content, resolved, new Date('2026-10-13T04:00:00Z')).conflicts.length, 0, 'adjacent hourly themes must not be reported as conflicts')
assert.equal(validateThemeSchedules(content), '', 'valid hourly themes should pass validation')
assert.match(validateThemeSchedules({ ...content, themes: [evergreen, { ...first, endAt: '2026-10-13T09:00' }] }), /later than its start time/, 'reversed schedules should be rejected')

console.log('Theme scheduler QA passed: hourly switching, manual overrides, boundaries, conflicts, and validation.')
