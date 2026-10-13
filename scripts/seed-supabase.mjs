import fs from 'node:fs/promises'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const root = path.resolve(import.meta.dirname, '..')
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'luna-public'
if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.')

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const documents = {
  content: JSON.parse(await fs.readFile(path.join(root, 'data', 'content.json'), 'utf8')),
  blogs: JSON.parse(await fs.readFile(path.join(root, 'data', 'blogs.json'), 'utf8')),
  enquiries: JSON.parse(await fs.readFile(path.join(root, 'data', 'enquiries.json'), 'utf8')),
}

const uploaded = new Map()
async function migrateValue(value) {
  if (Array.isArray(value)) return Promise.all(value.map(migrateValue))
  if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([name, child]) => [name, await migrateValue(child)])))
  if (typeof value !== 'string' || !value.startsWith('/uploads/')) return value
  if (uploaded.has(value)) return uploaded.get(value)
  const pathname = value.replace(/^\/uploads\//, 'uploads/')
  const localFile = path.join(root, 'public', value.replace(/^\//, ''))
  try {
    const body = await fs.readFile(localFile)
    const extension = path.extname(localFile).toLowerCase()
    const contentType = extension === '.webp' ? 'image/webp' : extension === '.png' ? 'image/png' : extension === '.jpg' || extension === '.jpeg' ? 'image/jpeg' : extension === '.mp4' ? 'video/mp4' : 'video/webm'
    const { error } = await supabase.storage.from(bucket).upload(pathname, body, { contentType, upsert: true, cacheControl: '31536000' })
    if (error) throw error
    const publicUrl = supabase.storage.from(bucket).getPublicUrl(pathname).data.publicUrl
    uploaded.set(value, publicUrl)
    return publicUrl
  } catch (error) {
    if (error?.code === 'ENOENT') return value
    throw error
  }
}

const rows = []
for (const [documentKey, value] of Object.entries(documents)) rows.push({ key: documentKey, value: await migrateValue(value), updated_at: new Date().toISOString() })
const { error } = await supabase.from('luna_documents').upsert(rows)
if (error) throw error
console.log(`Seeded ${rows.length} documents and ${uploaded.size} referenced media file(s).`)
