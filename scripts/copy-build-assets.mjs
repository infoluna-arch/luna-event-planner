import fs from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const source = path.join(root, 'dist', 'app-assets')
const target = path.join(root, 'public', 'app-assets')

await fs.rm(target, { recursive: true, force: true })
await fs.cp(source, target, { recursive: true })
