import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { fileHistory, getFile } from '../github/client'
import { repositoryKey } from '../github/storage'
import { friendlyGithubError, type GithubSettings } from '../github/types'
import { loadVersions, parseMapDocument, type Version } from '../draft/storage'
import type { LocalMapRecord, MapDocument } from '../types/map'

type Props = {
  record?: LocalMapRecord
  settings: GithubSettings
  onClose: () => void
  restore: (doc: MapDocument) => Promise<void>
}

export function VersionDialog({ record, settings, onClose, restore }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [local, setLocal] = useState<Version[]>([])
  const [remote, setRemote] = useState<Awaited<ReturnType<typeof fileHistory>>>([])
  const [cloud, setCloud] = useState(false)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    ref.current?.showModal()
    let stale = false
    async function load() {
      if (cloud && record?.path) {
        const rows = await fileHistory(settings, record.path)
        if (!stale) setRemote(rows)
      } else {
        const rows = await loadVersions(repositoryKey(settings), record?.id)
        if (!stale) setLocal(rows)
      }
    }
    void load().catch(e => { if (!stale) setError(friendlyGithubError(e)) })
      .finally(() => { if (!stale) setLoading(false) })
    return () => { stale = true }
  }, [record, settings, cloud])

  function switchSource(next: boolean) {
    if (cloud === next) return
    setError('')
    setLoading(true)
    setCloud(next)
  }

  async function recover(version: Version | string) {
    setRecovering(true)
    setError('')
    try {
      const doc = typeof version === 'string'
        ? parseMapDocument((await getFile(settings, record!.path!, version)).text)
        : version
      await restore(doc)
    } catch (e) {
      setError(friendlyGithubError(e))
    } finally { setRecovering(false) }
  }

  const entries = cloud ? remote.map(item => ({ id: item.sha, name: item.message, date: item.date, value: item.sha }))
    : local.map(item => ({ id: item.revision, name: item.title, date: item.updatedAt, value: item }))
  return <dialog ref={ref} className="modal import-dialog version-dialog"
    onCancel={event => { if (recovering) event.preventDefault(); else onClose() }}
    aria-label={record ? '历史版本' : '最近删除'} onKeyDown={e => e.stopPropagation()}>
    <header className="modal-header"><h2>{record ? '历史版本' : '最近删除'}</h2>
      <button className="icon-btn" disabled={recovering} aria-label="关闭历史" onClick={onClose}><X size={16} /></button></header>
    {record?.path && <div className="switch-row">
      <button disabled={recovering} aria-pressed={!cloud} onClick={() => switchSource(false)}>本机</button>
      <button disabled={recovering} aria-pressed={cloud} onClick={() => switchSource(true)}>GitHub</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {loading || recovering ? <p className="small-empty">{recovering ? '正在恢复副本…' : '正在读取…'}</p> : entries.length ? entries.map(item =>
      <div className="version-item" key={item.id}>
        <div><strong>{item.name}</strong><small>{new Date(item.date).toLocaleString('zh-CN')}</small></div>
        <button className="btn" onClick={() => void recover(item.value)}>恢复为副本</button>
      </div>) : !error && <p className="small-empty">暂无可恢复的版本</p>}
  </dialog>
}
