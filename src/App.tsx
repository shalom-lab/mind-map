import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ImportDialog } from './components/ImportDialog'
import { SettingsModal } from './components/SettingsModal'
import { TemplateDialog } from './components/TemplateDialog'
import { VersionDialog } from './components/VersionDialog'
import { readPreference, writePreference } from './preferences'
import { attachLocalDrafts, loadLocal } from './draft/storage'
import { createLocalMap, deleteMap, listVisibleMaps, publishMap, refreshMaps, renameMap, saveMapLocal } from './draft/sync'
import { loadSettings, repositoryKey } from './github/storage'
import { friendlyGithubError, type GithubSettings } from './github/types'
import { HomePage } from './pages/HomePage'
import type { LocalMapRecord, MapDocument } from './types/map'

const EditorPage = lazy(() => import('./pages/EditorPage').then(module => ({ default: module.EditorPage })))
type Toast = { kind: 'info' | 'error'; text: string }

export default function App() {
  const [settings, setSettings] = useState(loadSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  return <div className="app">
    <Workspace key={repositoryKey(settings)} settings={settings} onSettings={() => setSettingsOpen(true)} />
    {settingsOpen && <SettingsModal initial={settings} onClose={() => setSettingsOpen(false)} onSaved={setSettings} />}
  </div>
}

function Workspace({ settings, onSettings }: { settings: GithubSettings; onSettings: () => void }) {
  const repo = repositoryKey(settings)
  const [importOpen, setImportOpen] = useState(false)
  const [templates, setTemplates] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [maps, setMaps] = useState<LocalMapRecord[]>([])
  const [active, setActive] = useState<LocalMapRecord | null>(null)
  const editing = useRef<LocalMapRecord | null>(null)
  const [targetUid, setTargetUid] = useState<string>()
  const [bootDone, setBootDone] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [messages, setMessages] = useState<Toast[]>([])
  const toast = messages[0]
  const notify = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    setMessages(queue => queue.some(item => item.text === text) ? queue : [...queue, { text, kind }])
  }, [])
  const report = useCallback((error: unknown) => notify(friendlyGithubError(error), 'error'), [notify])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setMessages(queue => queue.slice(1)), toast.kind === 'error' ? 5500 : 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const reloadLocal = useCallback(async () => {
    const list = await listVisibleMaps(repo)
    setMaps(list)
    return list
  }, [repo])

  const sync = useCallback(async (quiet = false) => {
    setSyncing(true)
    try {
      const warnings = await refreshMaps(settings, id => editing.current?.id === id)
      await reloadLocal()
      if (warnings.length) notify(warnings.slice(0, 2).join(' '), 'error')
      else if (!quiet && repo) notify('已同步导图列表')
    } catch (error) {
      report(error)
    } finally {
      setSyncing(false)
    }
  }, [settings, repo, notify, reloadLocal, report])

  function open(record: LocalMapRecord, uid?: string) {
    const recentKey = 'recent:' + repo
    const recent = readPreference<string[]>(recentKey, [])
    writePreference(recentKey, [record.id, ...recent.filter(id => id !== record.id)].slice(0, 30))
    editing.current = record
    setTargetUid(uid)
    setActive(record)
  }

  useEffect(() => {
    let cancelled = false
    async function boot() {
      if (repo) await attachLocalDrafts(repo)
      if (cancelled) return
      await reloadLocal()
      if (cancelled) return
      setBootDone(true)
      if (repo) await sync(true)
      const link = new URLSearchParams(location.hash.slice(1))
      const id = link.get('map')
      if (!id || editing.current || cancelled) return
      const record = await loadLocal(repo, id)
      if (cancelled || editing.current) return
      if (record && !record.deleted) open(record, link.get('node') || undefined)
      else notify('当前数据仓中找不到关联的导图。', 'error')
    }
    void boot().catch(error => {
      if (!cancelled) {
        setBootDone(true)
        report(error)
      }
    })
    return () => { cancelled = true }
  }, [repo, sync, reloadLocal, notify, report])

  async function handleOpen(id: string, uid?: string) {
    const record = await loadLocal(repo, id)
    if (!record || record.deleted) {
      notify('找不到这张导图', 'error')
      await reloadLocal()
      return
    }
    open(record, uid)
  }

  async function handleRename(id: string, title: string) {
    const record = maps.find(item => item.id === id)
    if (!record) return
    try {
      await renameMap(record, title, settings)
      notify(repo ? '已重命名并同步' : '已在本机重命名')
    } catch (error) {
      report(error)
    } finally {
      await reloadLocal().catch(report)
    }
  }

  async function handleDelete(id: string) {
    const record = maps.find(item => item.id === id)
    if (!record) return
    try {
      notify(await deleteMap(record, settings))
    } catch (error) {
      report(error)
    } finally {
      await reloadLocal().catch(report)
    }
  }

  const saveDraft = useCallback(async (doc: MapDocument, dirty: boolean) => {
    const prev = editing.current
    if (!prev || prev.id !== doc.id) throw new Error('当前导图已切换。')
    const record = await saveMapLocal(prev, doc, dirty)
    editing.current = record
    setActive(record)
  }, [])

  async function handleSave(automatic = false) {
    const local = editing.current
    if (!local) return false
    setSaving(true)
    try {
      const record = await publishMap(local, settings)
      editing.current = record
      setActive(record)
      if (!automatic) notify(repo ? '已同步到数据仓' : '已保存到本机')
      return !!repo
    } catch (error) {
      notify('已保留本机草稿。' + friendlyGithubError(error), 'error')
      throw error
    } finally {
      setSaving(false)
    }
  }

  if (!bootDone) return <div className="boot">正在加载本机导图…</div>

  const newMap = () => void createLocalMap(repo).then(record => open(record)).catch(report)
  async function restore(doc: MapDocument) {
    const copy = await createLocalMap(repo, doc.title + '（恢复副本）', doc.mindMap)
    setDeleted(false)
    open(copy)
  }
  const common = { settings, onOpenSettings: onSettings, onNew: newMap, onImport: () => setImportOpen(true) }
  return <>
    {active ? (
      <Suspense fallback={<div className="boot">正在打开导图…</div>}>
        <EditorPage {...common} key={active.id} record={active} maps={maps} targetUid={targetUid}
          busy={saving} onSave={handleSave} onLocalDraft={saveDraft} onRestore={restore}
          onBack={() => {
            const latest = editing.current
            if (latest) {
              setMaps(previous => [latest, ...previous.filter(item => item.id !== latest.id)]
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
            }
            editing.current = null
            setActive(null)
            if (location.hash) history.replaceState(null, '', location.pathname + location.search)
            void reloadLocal().catch(report)
          }} />
      </Suspense>
    ) : (
      <HomePage {...common} maps={maps} busy={syncing}
        onTemplates={() => setTemplates(true)} onDeleted={() => setDeleted(true)}
        onOpen={(id, uid) => void handleOpen(id, uid).catch(report)}
        onRename={handleRename} onDelete={handleDelete} onRefresh={() => void sync()} />
    )}
    {templates && <TemplateDialog close={() => setTemplates(false)} create={async (name, data) => {
      open(await createLocalMap(repo, name, data))
      setTemplates(false)
    }} />}
    {deleted && <VersionDialog settings={settings} onClose={() => setDeleted(false)} restore={restore} />}
    {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onImport={async (title, data) => {
      open(await createLocalMap(repo, title, data))
    }} />}
    {toast && <div className={`toast toast-${toast.kind}`} role="status">{toast.text}</div>}
  </>
}
