import { withoutCustomBackground } from '../mindmap/themes'
import { BookOpen, History, Search, ChevronRight, Pencil, Settings } from 'lucide-react'
import { mapKey, initialScene, rememberPosition, rememberPreview, findPath, mergeBranch, bindReadingEmphasis } from '../mindmap/reading'
import { usePreference } from '../preferences'
import { VersionDialog } from '../components/VersionDialog'
import { CommandDialog } from '../components/CommandDialog'
import { KnowledgePanel } from '../components/KnowledgePanel'
import { titleFromNode } from '../types/map'
import { CanvasNavigation } from '../components/CanvasNavigation'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { MindMapInstance } from 'simple-mind-map'
import { EditorTools } from '../components/EditorTools'
import { MindMapCanvas } from '../components/MindMapCanvas'
import { isConfigured } from '../github/storage'
import type { GithubSettings } from '../github/types'
import { EXPORT_FORMATS, type ExportFormat } from '../mindmap/engine'
import { contentKey, type LocalMapRecord, type MapDocument, type MindMapFullData } from '../types/map'

interface Props {
  record: LocalMapRecord
  settings: GithubSettings
  busy: boolean
  onImport: () => void
  onNew: () => void
  onBack: () => void
  maps: LocalMapRecord[]
  targetUid?: string
  onSave: (automatic: boolean, commit: (write: () => Promise<void>) => Promise<void>) => Promise<void>
  onRestore: (doc: MapDocument) => Promise<void>
  onOpenSettings: () => void
  onLocalDraft: (doc: MapDocument, dirty: boolean) => Promise<void>
}

function readFullData(api: MindMapInstance): MindMapFullData {
  const raw = api.getData(true) as MindMapFullData
  return {
    root: raw.root,
    layout: raw.layout,
    theme: raw.theme,
    view: (raw.view as Record<string, unknown> | null) ?? null,
  }
}

export function EditorPage({
  record,
  maps,
  targetUid,
  settings,
  busy,
  onNew,
  onImport,
  onBack,
  onSave,
  onRestore,
  onOpenSettings,
  onLocalDraft,
}: Props) {
  const apiRef = useRef<MindMapInstance | null>(null)
  const [canvasApi, setCanvasApi] = useState<MindMapInstance | null>(null)
  const [scene, setScene] = useState(() => initialScene(record))
  const [focus, setFocus] = useState('')
  const [reading, setReading] = useState(false)
  const [selectedUid, setSelectedUid] = useState('')
  const [details, setDetails] = useState(false)
  const [versions, setVersions] = useState(false)
  const [commands, setCommands] = useState(false)
  const [autoSync, setAutoSync] = usePreference('auto-sync:' + record.repo, false)
  const [fullScene, setFullScene] = useState<MindMapFullData>(scene)
  const [locateUid, setLocateUid] = useState(targetUid)
  const attempted = useRef('')
  const positionKey = mapKey(record)
  const lastStamp = useRef(record.updatedAt)
  const [title, setTitle] = useState(record.title)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(record.title)
  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const [layout, setLayout] = useState(record.mindMap.layout || 'mindMap')
  const [theme, setTheme] = useState(record.mindMap.theme?.template || 'default')
  const [pending, setPending] = useState(false)
  const [draftError, setDraftError] = useState('')
  const changes = useRef(0)
  const [exporting, setExporting] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [format, setFormat] = useState<ExportFormat>('png')
  const [filename, setFilename] = useState('')
  const [withConfig, setWithConfig] = useState(true)
  const [transparent, setTransparent] = useState(false)
  const [exportError, setExportError] = useState('')
  const configured = isConfigured(settings)
  useEffect(() => {
    const changed = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (detail.repo === record.repo) setAutoSync(detail.enabled)
    }
    window.addEventListener('map-auto-sync', changed)
    return () => window.removeEventListener('map-auto-sync', changed)
  }, [record.repo, setAutoSync])
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const titleRef = useRef(record.title)
  const initialDirty = useRef(record.dirty)
  const localKey = useRef('')
  const remoteKey = useRef<string | null>(null)
  const uploading = useRef<Promise<void> | null>(null)
  const pendingWrite = useRef(Promise.resolve())
  const enqueue = useCallback((write: () => Promise<void>) => {
    const result = pendingWrite.current.then(write)
    pendingWrite.current = result.catch(() => {})
    return result
  }, [])

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    }
  }, [editingTitle])

  useEffect(() => {
    return () => {
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    }
  }, [])

  const currentDoc = useCallback((): MapDocument | null => {
    const api = apiRef.current
    if (!api) return null
    const data = readFullData(api)
    return {
      version: 1,
      id: record.id,
      title: titleRef.current.trim() || '未命名导图',
      updatedAt: new Date().toISOString(),
      mindMap: focus ? mergeBranch(fullScene, focus, data) : data,
    }
  }, [record.id, focus, fullScene])

  const flushDraft = useCallback(() => {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    draftTimerRef.current = null
    if (reading && !pending) return pendingWrite.current
    const doc = currentDoc()
    if (!doc) return pendingWrite.current
    const revision = changes.current
    return enqueue(async () => {
      const key = contentKey(doc)
      if (localKey.current !== key) {
        await onLocalDraft(doc, !!uploading.current || remoteKey.current !== key)
        lastStamp.current = doc.updatedAt
        localKey.current = key
      }
      if (revision === changes.current) {
        setPending(false)
        setDraftError('')
      }
    })
  }, [currentDoc, enqueue, onLocalDraft, reading, pending])

  const showDraftError = useCallback((error: unknown) => {
    setDraftError(error instanceof Error && error.message.includes('其他页面')
      ? error.message : '草稿写入失败，请重试或导出备份。')
  }, [])

  const scheduleDraft = useCallback(() => {
    changes.current++
    setPending(true)
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    draftTimerRef.current = setTimeout(() => {
      void flushDraft().catch(showDraftError)
    }, 450)
  }, [flushDraft, showDraftError])

  useEffect(() => {
    const persist = () => {
      if (document.hidden && draftTimerRef.current) void flushDraft().catch(showDraftError)
    }
    document.addEventListener('visibilitychange', persist)
    return () => document.removeEventListener('visibilitychange', persist)
  }, [flushDraft, showDraftError])

  const handleReady = useCallback((api: MindMapInstance) => {
    apiRef.current = api
    const doc = currentDoc()
    if (doc && !localKey.current) {
      localKey.current = contentKey(doc)
      remoteKey.current = initialDirty.current ? null : localKey.current
    }
    setCanvasApi(api)
    api.setMode(reading ? 'readonly' : 'edit')
    if (locateUid) {
      const locate = () => {
        api.off('node_tree_render_end', locate)
        api.execCommand('GO_TARGET_NODE', locateUid)
      }
      if (api.renderer.root) locate()
      else api.on('node_tree_render_end', locate)
    }
  }, [currentDoc, locateUid, reading])

  const commitTitle = () => {
    const next = titleDraft.trim() || '未命名导图'
    if (next !== title) {
      titleRef.current = next
      setTitle(next)
      scheduleDraft()
    }
    setEditingTitle(false)
  }

  const handleLayout = (value: string) => {
    setLayout(value)
    apiRef.current?.setLayout(value)
    scheduleDraft()
  }

  const handleTheme = (value: string) => {
    setTheme(value)
    const api = apiRef.current
    if (api && api.getTheme() !== value) {
      api.setThemeConfig(withoutCustomBackground(api.getCustomThemeConfig()), true)
      api.setTheme(value)
    }
    scheduleDraft()
  }

  const handleSave = async (automatic = false) => {
    try {
      await flushDraft()
    } catch (error) {
      showDraftError(error)
      return
    }
    if (uploading.current) return uploading.current
    const sentKey = localKey.current
    const task = onSave(automatic, write => enqueue(async () => {
      await write()
      remoteKey.current = sentKey
    })).catch(() => { /* The workspace reports remote errors and retains the local draft. */ })
    uploading.current = task
    try { await task }
    finally { uploading.current = null }
  }

  const autoSave = useEffectEvent(() => handleSave(true))
  useEffect(() => {
    if (!configured || !autoSync || busy || pending || draftError || !record.dirty ||
      !changes.current || attempted.current === record.revision) return
    const timer = window.setTimeout(() => {
      attempted.current = record.revision
      void autoSave()
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [configured, autoSync, busy, pending, draftError, record.revision, record.dirty])

  useEffect(() => {
    if (reading && canvasApi) return bindReadingEmphasis(canvasApi)
  }, [reading, canvasApi])

  const focusPath = focus ? findPath(fullScene.root, focus) : []
  async function changeFocus(uid: string) {
    if (!canvasApi || uid === focus) return
    try { await flushDraft() } catch (error) { showDraftError(error); return }
    const full = currentDoc()!.mindMap
    if (uid === full.root.data.uid) uid = ''
    const branch = uid ? findPath(full.root, uid).at(-1) : null
    if (uid && !branch) return
    if (!focus) rememberPosition(canvasApi, positionKey)
    setFullScene(full)
    setLocateUid(undefined)
    const next = branch ? { ...full, root: structuredClone(branch), view: null } : { ...full, restoredPosition: true }
    if (branch) next.root.data.expand = true
    setScene(next)
    setSelectedUid('')
    setDetails(false)
    setFocus(uid)
    setCanvasApi(null)
  }

  function toggleReading() {
    if (!canvasApi) return
    if (!reading) {
      canvasApi.painter.onEndPainter()
      canvasApi.updateConfig({ useLeftKeySelectionRightKeyDrag: false })
    }
    canvasApi.setMode(reading ? 'edit' : 'readonly')
    setReading(!reading)
    setDetails(!reading && window.matchMedia('(max-width: 720px) and (orientation: portrait)').matches)
  }

  const openBranch = useEffectEvent((uid: string) => changeFocus(uid))
  const saveShortcut = useEffectEvent(() => {
    if (busy || reading) return
    titleInputRef.current?.blur()
    apiRef.current?.renderer.textEdit.hideEditTextBox()
    void handleSave()
  })

  useEffect(() => {
    if (!canvasApi) return
    const choose = (target: unknown, mouse: unknown) => {
      const node = target as import('simple-mind-map').RenderNode
      const uid = String(node.getData('uid') || '')
      setSelectedUid(uid)
      if (reading && mouse instanceof MouseEvent && mouse.detail === 2) void openBranch(uid)
    }
    const keys = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open], .modal-backdrop') || event.isComposing) return
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key !== 'k' && key !== 's') return
      event.preventDefault()
      event.stopPropagation()
      if (key === 'k') setCommands(true)
      else if (!event.repeat) saveShortcut()
    }
    const persist = () => { if (!focus) rememberPosition(canvasApi, positionKey) }
    let timer: number
    const moved = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(persist, 500)
    }
    canvasApi.on('node_click', choose)
    canvasApi.on('view_data_change', moved)
    window.addEventListener('keydown', keys, true)
    window.addEventListener('pagehide', persist)
    return () => {
      window.clearTimeout(timer)
      canvasApi.off('node_click', choose)
      canvasApi.off('view_data_change', moved)
      window.removeEventListener('keydown', keys, true)
      window.removeEventListener('pagehide', persist)
    }
  }, [canvasApi, reading, focus, positionKey])

  const leaveEditor = async (next: () => void) => {
    const revision = changes.current
    try { await flushDraft() }
    catch (error) { showDraftError(error); return }
    if (uploading.current) await uploading.current
    if (configured && autoSync && changes.current && localKey.current !== remoteKey.current &&
      !draftError && (next === onBack || next === onNew || next === onImport)) {
      await handleSave(true)
    }
    // Changes made during a slow upload must reach IndexedDB before unmounting.
    if (revision !== changes.current) {
      try { await flushDraft() }
      catch (error) { showDraftError(error); return }
    }
    if (canvasApi && !focus) rememberPosition(canvasApi, positionKey)
    if (canvasApi && !focus && next === onBack) rememberPreview(canvasApi, positionKey, lastStamp.current)
    next()
  }

  const handleExport = async () => {
    const api = apiRef.current
    if (!api) return
    setExporting(true)
    try {
      setExportError('')
      const args = format === 'json' || format === 'smm' ? [withConfig]
        : format === 'png' ? [transparent] : []
      const result = await api.export(format, true, filename.trim(), ...args)
      if (!result) throw new Error('导出失败，请重试或选择其他格式。')
      setExportOpen(false)
    } catch (error) {
      setExportError(error instanceof Error ? error.message : '导出失败，请重试。')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className={reading ? 'editor reading' : 'editor'}>
      <header className="editor-header">
        <div className="editor-left">
          <button type="button" className="btn ghost" onClick={() => void leaveEditor(onBack)}>
            ← 返回
          </button>
          {focus && <nav className="focus-trail" aria-label="分支路径">
            {focusPath.map((item, index) => <button key={index} onClick={() => void changeFocus(index ? String(item.data.uid) : '')}>
              {index > 0 && <ChevronRight size={12} />}{titleFromNode(item)}
            </button>)}
          </nav>}
          {editingTitle ? (
            <input
              ref={titleInputRef}
              className="title-input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commitTitle()
                }
                if (e.key === 'Escape') {
                  setTitleDraft(title)
                  setEditingTitle(false)
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="title-btn"
              hidden={!!focus}
              disabled={reading}
              onClick={() => {
                setTitleDraft(title)
                setEditingTitle(true)
              }}
              title="点击重命名"
            >
              {title || '未命名导图'}
            </button>
          )}
          {draftError ? <span className="badge warn">保存失败</span>
            : pending ? <span className="badge">保存草稿中…</span>
            : !configured ? <span className="badge">已存本机</span>
            : record.dirty || !record.sha ? <span className="badge warn">已存本机 · 待同步</span>
            : <span className="badge ok">{autoSync ? '自动同步已开启' : '已同步'}</span>}
        </div>

        <div className="editor-actions">
          <button className="btn command-open" aria-label="命令面板" title="命令面板  Ctrl + K" onClick={() => setCommands(true)}><Search size={15} /></button>
          <button className="btn" onClick={toggleReading} disabled={!canvasApi}>
            {reading ? <><Pencil size={14} />编辑</> : <><BookOpen size={14} />阅读</>}
          </button>
          {reading && <button className="btn" aria-expanded={details} onClick={() => setDetails(!details)}>
            {details ? '收起详情' : '查看详情'}
          </button>}
          {!reading && <>
          <button className="btn" title="历史版本" aria-label="历史版本" disabled={busy}
            onClick={() => void leaveEditor(() => setVersions(true))}><History size={15} /></button>
          <button type="button" className="btn" disabled={busy} onClick={() => void leaveEditor(onNew)}>新建</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void leaveEditor(onImport)}>导入</button>
          <button type="button" className="btn" onClick={() => {
            setFilename(title.trim() || '思维导图')
            setExportError('')
            setExportOpen(true)
          }}>{focus ? '导出分支' : '导出…'}</button>

          <button type="button" className="btn" disabled={busy} onClick={() => void leaveEditor(onOpenSettings)}>
            <Settings size={14} />设置
          </button>
          <button
            type="button"
            className="btn primary"
            title="保存导图 (Ctrl / ⌘ + S)"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            {busy ? '保存中…' : configured ? '保存' : '保存到本地'}
          </button>
          </>}
        </div>
      </header>

      {draftError && <div className="banner error" role="alert">{draftError}
        <button className="linkish" onClick={() => void flushDraft().catch(showDraftError)}>重试</button>
      </div>}

      <div className="canvas">
        {!reading && <EditorTools maps={maps} mapId={record.id} storageKey={positionKey} onChange={scheduleDraft} api={canvasApi} layout={layout} theme={theme}
          onFocus={uid => void changeFocus(uid)} onLayout={handleLayout} onTheme={handleTheme} />}
        {reading && details && canvasApi && <aside className="map-panel reading-panel" aria-label="知识点详情">
          <div className="drawer-body"><KnowledgePanel api={canvasApi} maps={maps} mapId={record.id} storageKey={positionKey} uid={selectedUid} jump={setSelectedUid} /></div>
        </aside>}
        <MindMapCanvas
          key={focus}
          sceneKey={record.id}
          locateOnOpen={!!locateUid}
          data={scene}
          onReady={handleReady}
          onChange={reading ? () => {} : scheduleDraft}
        />
      </div>

      {versions && <VersionDialog record={record} settings={settings} onClose={() => setVersions(false)} restore={onRestore} />}
      {commands && canvasApi && <CommandDialog api={canvasApi} close={() => setCommands(false)}
        reading={reading} toggleReading={toggleReading} focus={uid => void changeFocus(uid)}
        configured={configured} autoSync={autoSync} toggleSync={() => setAutoSync(!autoSync)}
        history={() => void leaveEditor(() => setVersions(true))} />}

      {exportOpen && (
        <div className="modal-backdrop">
          <form className="modal narrow" role="dialog" aria-modal="true" aria-labelledby="export-title"
            onKeyDown={e => {
              e.stopPropagation()
              if (e.key === 'Escape' && !exporting) setExportOpen(false)
            }}
            onSubmit={e => { e.preventDefault(); if (!exporting) void handleExport() }}>
            <header className="modal-header"><h2 id="export-title">导出导图</h2></header>
            <label className="field"><span>文件名（自动添加扩展名）</span>
              <input autoFocus required value={filename} disabled={exporting} onChange={e => setFilename(e.target.value)} />
            </label>
            <label className="field"><span>格式</span>
              <select value={format} disabled={exporting} onChange={e => setFormat(e.target.value as ExportFormat)}>
                {EXPORT_FORMATS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            {(format === 'json' || format === 'smm') && (
              <label><input type="checkbox" checked={withConfig} disabled={exporting}
                onChange={e => setWithConfig(e.target.checked)} /> 包含主题、结构和视图</label>
            )}
            {format === 'png' && (
              <label><input type="checkbox" checked={transparent} disabled={exporting}
                onChange={e => setTransparent(e.target.checked)} /> 透明背景</label>
            )}
            {exportError && <p role="alert">{exportError}</p>}
            <footer className="modal-footer">
              <button type="button" className="btn" disabled={exporting} onClick={() => setExportOpen(false)}>取消</button>
              <button className="btn primary" disabled={exporting || !filename.trim()}>{exporting ? '导出中…' : '导出'}</button>
            </footer>
          </form>
        </div>
      )}

      {canvasApi && <CanvasNavigation api={canvasApi} reading={reading} />}
    </div>
  )
}
