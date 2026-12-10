import type { BlogListResponse, BlogPost, Enquiry, HealthSummary, SiteContent } from './types'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Request failed.')
  return data as T
}

export const api = {
  content: () => { const preview = new URLSearchParams(window.location.search).get('themePreview'); return request<SiteContent>(preview ? `/api/content?themePreview=${encodeURIComponent(preview)}` : '/api/content') },
  adminContent: () => request<SiteContent>('/api/admin/content'),
  session: () => request<{ authenticated: boolean }>('/api/admin/session'),
  login: (password: string) => request<{ authenticated: boolean }>('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => request<{ authenticated: boolean }>('/api/admin/logout', { method: 'POST' }),
  saveContent: (content: SiteContent) => request<{ content: SiteContent; message: string }>('/api/admin/content', { method: 'PUT', body: JSON.stringify(content) }),
  resetContent: () => request<{ content: SiteContent; message: string }>('/api/admin/content/reset', { method: 'POST' }),
  enquiries: () => request<Enquiry[]>('/api/admin/enquiries'),
  health: () => request<HealthSummary>('/api/admin/health'),
  updateEnquiry: (id: string, status: string) => request<Enquiry>(`/api/admin/enquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteEnquiry: (id: string) => request<{ deleted: boolean }>(`/api/admin/enquiries/${id}`, { method: 'DELETE' }),
  blogs: (page = 1) => request<BlogListResponse>(`/api/blogs?page=${page}`),
  blog: (slug: string) => request<BlogPost | { redirectSlug: string }>(`/api/blogs/${encodeURIComponent(slug)}`),
  adminBlogs: () => request<BlogPost[]>('/api/admin/blogs'),
  adminBlog: (id: string) => request<BlogPost>(`/api/admin/blogs/${encodeURIComponent(id)}`),
  createBlog: (post: Partial<BlogPost>) => request<BlogPost>('/api/admin/blogs', { method: 'POST', body: JSON.stringify(post) }),
  updateBlog: (id: string, post: Partial<BlogPost>) => request<BlogPost>(`/api/admin/blogs/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(post) }),
  deleteBlog: (id: string) => request<{ deleted: boolean }>(`/api/admin/blogs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  submitEnquiry: (payload: Record<string, unknown>) => request<{ id: string; message: string }>('/api/enquiries', { method: 'POST', body: JSON.stringify(payload) }),
  upload: async (file: File) => {
    const form = new FormData(); form.append('image', file)
    const response = await fetch('/api/admin/upload', { method: 'POST', body: form, credentials: 'same-origin' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Upload failed.')
    return data as { url: string; width: number; height: number; ratio: number; orientation: string }
  },
  uploadThemeVideo: async (file: File) => {
    const form = new FormData(); form.append('video', file)
    const response = await fetch('/api/admin/theme-video', { method: 'POST', body: form, credentials: 'same-origin' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Video upload failed.')
    return data as { url: string; size: number; type: string }
  },
  uploadBlogImage: async (file: File) => {
    const form = new FormData(); form.append('image', file)
    const response = await fetch('/api/admin/blog-image', { method: 'POST', body: form, credentials: 'same-origin' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Blog image upload failed.')
    return data as { url: string; width: number; height: number; type: string }
  },
  downloadImageBackup: async (url: string, filename: string) => {
    const response = await fetch(`/api/admin/image-backup?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`, { credentials: 'same-origin' })
    if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Image download failed.') }
    return response.blob()
  },
}
