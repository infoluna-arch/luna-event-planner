import { createContext, ReactNode, useContext, useEffect, useState } from 'react'
import { Download, HardDriveDownload, X } from 'lucide-react'
import { api } from './api'

export type BackupUpload = { filename: string; url: string; file?: File }
type BackupReminderValue = { remindUploads: (uploads: BackupUpload[]) => void }

const BackupReminderContext = createContext<BackupReminderValue>({ remindUploads: () => undefined })

export const useBackupReminder = () => useContext(BackupReminderContext)

export function BackupReminderProvider({ children }: { children: ReactNode }) {
  const [uploads, setUploads] = useState<BackupUpload[]>([])
  const [downloading, setDownloading] = useState('')
  const [error, setError] = useState('')
  const remindUploads = (next: BackupUpload[]) => { if (next.length) { setUploads(next); setError('') } }

  useEffect(() => {
    document.body.classList.toggle('modal-open', uploads.length > 0)
    return () => document.body.classList.remove('modal-open')
  }, [uploads.length])

  const download = async (item: BackupUpload) => {
    setDownloading(item.url); setError('')
    try {
      const blob = item.file || await api.downloadImageBackup(item.url, item.filename)
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = item.filename || 'luna-image-backup'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The image could not be downloaded. Please try again.')
    } finally { setDownloading('') }
  }

  return <BackupReminderContext.Provider value={{ remindUploads }}>
    {children}
    {uploads.length > 0 && <div className="backup-reminder-backdrop" role="presentation">
      <section className="backup-reminder" role="dialog" aria-modal="true" aria-labelledby="backup-reminder-title">
        <button className="backup-reminder-close" onClick={() => setUploads([])} aria-label="Close backup reminder"><X /></button>
        <span className="backup-reminder-icon"><HardDriveDownload /></span>
        <p className="admin-eyebrow">Upload complete</p>
        <h2 id="backup-reminder-title">Save a copy of your image</h2>
        <p>Image uploaded successfully. Backup reminder: Supabase Free Plan projects may be paused due to inactivity. Please save a copy of this image on your computer so you can reuse it if the database or storage becomes unavailable. A database backup does not replace a copy of your uploaded image.</p>
        <div className="backup-reminder-list">{uploads.map((item, index) => <article key={`${item.url}-${index}`}>
          <img src={item.url} alt="" />
          <span><strong>{item.filename}</strong><small>Original upload available to download</small></span>
          <button onClick={() => download(item)} disabled={downloading === item.url}><Download />{downloading === item.url ? 'Preparing…' : 'Download Image'}</button>
        </article>)}</div>
        {error && <p className="backup-reminder-error" role="alert">{error}</p>}
        <footer><button onClick={() => setUploads([])}>Done</button></footer>
      </section>
    </div>}
  </BackupReminderContext.Provider>
}
