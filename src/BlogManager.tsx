import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Eye, FileText, Image as ImageIcon, LoaderCircle, Plus, Save, Search, Send, Trash2, Upload, X } from 'lucide-react'
import { api } from './api'
import type { BlogPost, BlogStatus } from './types'
import { useBackupReminder } from './BackupReminder'

const blankPost = (): BlogPost => ({ id: '', title: '', slug: '', slugHistory: [], excerpt: '', content: '', featuredImage: '', featuredImageWidth: 0, featuredImageHeight: 0, imageAlt: '', seoTitle: '', metaDescription: '', canonicalUrl: '', author: 'Luna Event Planners', category: '', tags: [], status: 'draft', scheduleTimezone: 'Asia/Kolkata', scheduledAt: '', publishedAt: '', createdAt: '', updatedAt: '' })
const slugify = (value: string) => value.toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120)
const formatDate = (value: string) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—'

export default function BlogManager() {
  const { remindUploads } = useBackupReminder()
  const [posts, setPosts] = useState<BlogPost[]>([])
  const [editing, setEditing] = useState<BlogPost | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [dateFilter, setDateFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [slugEdited, setSlugEdited] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const load = () => { setLoading(true); api.adminBlogs().then(setPosts).catch((reason) => setError(reason.message)).finally(() => setLoading(false)) }
  useEffect(load, [])
  const counts = useMemo(() => ({ total: posts.length, published: posts.filter((post) => post.status === 'published').length, draft: posts.filter((post) => post.status === 'draft' || post.status === 'unpublished').length, scheduled: posts.filter((post) => post.status === 'scheduled').length }), [posts])
  const filtered = useMemo(() => posts.filter((post) => {
    const searchable = `${post.title} ${post.category} ${post.tags.join(' ')}`.toLowerCase()
    const relevantDate = post.publishedAt || post.scheduledAt || post.updatedAt
    return (filter === 'all' || post.status === filter) && searchable.includes(query.toLowerCase()) && (!dateFilter || relevantDate.slice(0, 10) === dateFilter)
  }).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))), [dateFilter, filter, posts, query])
  const choose = (post: BlogPost) => { setEditing({ ...post }); setSlugEdited(true); setError(''); setNotice('') }
  const create = () => { setEditing(blankPost()); setSlugEdited(false); setError(''); setNotice('') }
  const update = <K extends keyof BlogPost>(key: K, value: BlogPost[K]) => setEditing((current) => current ? { ...current, [key]: value } : current)
  const changeTitle = (title: string) => setEditing((current) => current ? { ...current, title, slug: slugEdited ? current.slug : slugify(title), seoTitle: current.seoTitle || title } : current)
  const persist = async (status: BlogStatus, preview = false) => {
    if (!editing) return
    const previewWindow = preview ? window.open('', '_blank') : null
    setSaving(true); setError(''); setNotice('')
    try {
      const payload = { ...editing, status, metaDescription: editing.metaDescription || editing.excerpt, seoTitle: editing.seoTitle || editing.title }
      const saved = editing.id ? await api.updateBlog(editing.id, payload) : await api.createBlog(payload)
      setPosts((current) => [saved, ...current.filter((post) => post.id !== saved.id)])
      setEditing(saved); setSlugEdited(true); setNotice(status === 'published' ? 'Blog published.' : status === 'scheduled' ? 'Blog scheduled.' : status === 'unpublished' ? 'Blog unpublished.' : 'Draft saved.')
      if (previewWindow) { previewWindow.opener = null; previewWindow.location.href = `/blog/preview/${saved.id}` }
    } catch (reason) { previewWindow?.close(); setError(reason instanceof Error ? reason.message : 'Could not save the blog.') } finally { setSaving(false) }
  }
  const remove = async () => {
    if (!editing?.id || !window.confirm(`Delete “${editing.title}”? This cannot be undone.`)) return
    setSaving(true); setError('')
    try { await api.deleteBlog(editing.id); setPosts((current) => current.filter((post) => post.id !== editing.id)); setEditing(null); setNotice('Blog deleted.') } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not delete the blog.') } finally { setSaving(false) }
  }
  const upload = async (file?: File) => {
    if (!file || !editing) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('Use a PNG, JPEG, or WebP image.'); return }
    if (file.size > 8 * 1024 * 1024) { setError('Choose an image smaller than 8 MB.'); return }
    setUploading(true); setError('')
    try { const image = await api.uploadBlogImage(file); setEditing((current) => current ? { ...current, featuredImage: image.url, featuredImageWidth: image.width, featuredImageHeight: image.height } : current); remindUploads([{ filename: file.name, url: image.url, file }]) } catch (reason) { setError(reason instanceof Error ? reason.message : 'Image upload failed.') } finally { setUploading(false) }
  }
  return <div className="blog-admin">
    <section className="blog-admin-heading"><div><p className="admin-eyebrow">SEO publishing</p><h2>Blog management</h2><p>Create searchable, image-led planning stories and control when they become public.</p></div><button onClick={create}><Plus />Create blog</button></section>
    {(notice || error) && <div className={`blog-admin-notice ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>{error || notice}</div>}
    <div className="blog-summary" aria-label="Blog status summary"><div><strong>{counts.total}</strong><span>Total blogs</span></div><div><strong>{counts.published}</strong><span>Published</span></div><div><strong>{counts.draft}</strong><span>Draft or unpublished</span></div><div><strong>{counts.scheduled}</strong><span>Scheduled</span></div></div>
    {editing ? <section className="admin-panel blog-editor"><header><button className="blog-back" onClick={() => setEditing(null)}><ArrowLeft />All blogs</button><div><button onClick={() => persist(editing.status || 'draft', true)} disabled={saving}><Eye />Save & preview</button><button onClick={() => persist('draft')} disabled={saving}><Save />Save draft</button></div></header><div className="blog-editor-grid"><div className="blog-editor-main"><label>Blog title<input value={editing.title} maxLength={180} onChange={(event) => changeTitle(event.target.value)} /></label><label>URL slug<span className="field-guidance">Lowercase words separated by hyphens</span><input value={editing.slug} maxLength={120} onChange={(event) => { setSlugEdited(true); update('slug', slugify(event.target.value)) }} /></label><label>Short description or excerpt<span className="field-guidance">{editing.excerpt.length}/500</span><textarea rows={4} maxLength={500} value={editing.excerpt} onChange={(event) => update('excerpt', event.target.value)} /></label><label>Main content<span className="field-guidance">Markdown: ## headings, lists, links, bold and images</span><textarea className="blog-content-editor" rows={18} value={editing.content} onChange={(event) => update('content', event.target.value)} placeholder={'## A helpful section\n\nWrite a clear paragraph.\n\n- Add useful details\n- Keep ideas easy to scan\n\n[Plan your event](/#contact)'} /></label><div className="blog-editor-row"><label>Author<input value={editing.author} onChange={(event) => update('author', event.target.value)} /></label><label>Category<input value={editing.category} onChange={(event) => update('category', event.target.value)} /></label></div><label>Tags<span className="field-guidance">Comma separated</span><input value={editing.tags.join(', ')} onChange={(event) => update('tags', event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean))} /></label></div><aside className="blog-editor-side"><section><h3>Featured image</h3>{editing.featuredImage ? <img className="blog-image-preview" src={editing.featuredImage} alt={editing.imageAlt || ''} /> : <div className="blog-image-empty"><ImageIcon />No image selected</div>}<label className="blog-upload"><Upload />{uploading ? 'Uploading…' : 'Upload image'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={(event) => upload(event.target.files?.[0])} /></label>{editing.featuredImage && <button className="blog-remove-image" onClick={() => setEditing((current) => current ? { ...current, featuredImage: '', featuredImageWidth: 0, featuredImageHeight: 0 } : current)}><X />Remove image</button>}<label>Image alternative text<input value={editing.imageAlt} onChange={(event) => update('imageAlt', event.target.value)} /></label></section><section><h3>Search preview</h3><label>SEO title<span className="field-guidance">{editing.seoTitle.length}/60 suggested</span><input value={editing.seoTitle} onChange={(event) => update('seoTitle', event.target.value)} /></label><label>Meta description<span className="field-guidance">{editing.metaDescription.length}/160 suggested</span><textarea rows={4} value={editing.metaDescription} onChange={(event) => update('metaDescription', event.target.value)} /></label><label>Optional canonical URL<input type="url" placeholder="https://…" value={editing.canonicalUrl} onChange={(event) => update('canonicalUrl', event.target.value)} /></label><div className="search-snippet"><strong>{editing.seoTitle || editing.title || 'Blog title'}</strong><span>/blog/{editing.slug || 'article-slug'}</span><p>{editing.metaDescription || editing.excerpt || 'The search description will appear here.'}</p></div></section><section><h3>Publishing</h3><label>Scheduled date and time<span className="field-guidance">Asia/Kolkata</span><input type="datetime-local" value={editing.scheduledAt} onChange={(event) => update('scheduledAt', event.target.value)} /></label><dl><div><dt>Status</dt><dd><span className={`blog-status ${editing.status}`}>{editing.status}</span></dd></div><div><dt>Published</dt><dd>{formatDate(editing.publishedAt)}</dd></div><div><dt>Updated</dt><dd>{formatDate(editing.updatedAt)}</dd></div></dl><div className="blog-publish-actions"><button onClick={() => persist('published')} disabled={saving}><Send />Publish now</button><button onClick={() => persist('scheduled')} disabled={saving || !editing.scheduledAt}>Schedule</button>{editing.status === 'published' && <button className="secondary" onClick={() => persist('unpublished')} disabled={saving}>Unpublish</button>}{editing.status === 'scheduled' && <button className="secondary" onClick={() => persist('draft')} disabled={saving}>Move to draft</button>}</div>{editing.id && <button className="blog-delete" onClick={remove} disabled={saving}><Trash2 />Delete blog</button>}</section></aside></div></section> : <section className="admin-panel blog-list-panel"><div className="blog-list-tools"><label><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, category or tag" /></label><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter blog status"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="unpublished">Unpublished</option></select><input className="blog-date-filter" type="date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} aria-label="Filter blogs by date" /></div>{loading ? <div className="blog-admin-empty"><LoaderCircle className="spin" />Loading blogs…</div> : filtered.length ? <div className="blog-admin-list">{filtered.map((post) => <button key={post.id} onClick={() => choose(post)}><span className="blog-admin-thumb">{post.featuredImage ? <img src={post.featuredImage} alt="" /> : <FileText />}</span><span><strong>{post.title}</strong><small>Updated {formatDate(post.updatedAt)}{post.status === 'scheduled' ? ` · Scheduled ${post.scheduledAt.replace('T', ' ')} ${post.scheduleTimezone}` : post.publishedAt ? ` · Published ${formatDate(post.publishedAt)}` : ''}</small></span><span className={`blog-status ${post.status}`}>{post.status}</span></button>)}</div> : <div className="blog-admin-empty"><FileText /><strong>No matching blogs</strong><p>Create the first Luna planning story or change the filters.</p><button onClick={create}><Plus />Create blog</button></div>}</section>}
  </div>
}
