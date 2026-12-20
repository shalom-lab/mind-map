import { withoutCustomBackground } from '../mindmap/themes'
import { CanvasNavigation } from '../components/CanvasNavigation'
import { useCallback, useEffect, useRef, useState } from 'react'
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
  onSave: () => Promise<boolean>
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
  onOpenSettings,
  onLocalDraft,
}: Props) {
  const apiRef = useRef<MindMapInstance | null>(null)
  const [canvasApi, setCanvasApi] = useState<MindMapInstance | null>(null)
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
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const titleRef = useRef(record.title)
  const initialDirty = useRef(record.dirty)
  const localKey = useRef('')
  const remoteKey = useRef<string | null>(null)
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
    return {
      version: 1,
      id: record.id,
      title: titleRef.current.trim() || '未命名导图',
      updatedAt: new Date().toISOString(),
      mindMap: readFullData(api),
    }
  }, [record.id])

  const flushDraft = useCallback(() => {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    draftTimerRef.current = null
    const doc = currentDoc()
    if (!doc) return pendingWrite.current
    const revision = changes.current
    return enqueue(async () => {
      const key = contentKey(doc)
      if (localKey.current !== key) {
        await onLocalDraft(doc, remoteKey.current !== key)
        localKey.current = key
      }
      if (revision === changes.current) {
        setPending(false)
        setDraftError('')
      }
    })
  }, [currentDoc, enqueue, onLocalDraft])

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
    if (doc) {
      localKey.current = contentKey(doc)
      remoteKey.current = initialDirty.current ? null : localKey.current
    }
    setCanvasApi(api)
    if (targetUid) {
      const locate = () => {
        api.off('node_tree_render_end', locate)
        api.execCommand('GO_TARGET_NODE', targetUid)
      }
      if (api.renderer.root) locate()
      else api.on('node_tree_render_end', locate)
    }
  }, [currentDoc, targetUid])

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

  const handleSave = async () => {
    try {
      await flushDraft()
    } catch (error) {
      showDraftError(error)
      return
    }
    await enqueue(async () => {
      const synced = await onSave()
      if (synced) remoteKey.current = localKey.current
    }).catch(() => { /* The workspace reports remote errors and retains the local draft. */ })
  }

  const leaveEditor = async (next: () => void) => {
    try { await flushDraft() }
    catch (error) { showDraftError(error); return }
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
    <div className="editor">
      <header className="editor-header">
        <div className="editor-left">
          <button type="button" className="btn ghost" onClick={() => void leaveEditor(onBack)}>
            ← 返回
          </button>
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
            : <span className="badge ok">已同步</span>}
        </div>

        <div className="editor-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => void leaveEditor(onNew)}>新建</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void leaveEditor(onImport)}>导入</button>
          <button type="button" className="btn" onClick={() => {
            setFilename(title.trim() || '思维导图')
            setExportError('')
            setExportOpen(true)
          }}>导出…</button>

          <button type="button" className="btn" disabled={busy} onClick={() => void leaveEditor(onOpenSettings)}>
            <span className="ui-emoji" aria-hidden="true">⚙️</span>设置
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            {busy ? '保存中…' : configured ? '保存' : '保存到本地'}
          </button>
        </div>
      </header>

      {draftError && <div className="banner error" role="alert">{draftError}
        <button className="linkish" onClick={() => void flushDraft().catch(showDraftError)}>重试</button>
      </div>}

      <div className="canvas">
        <EditorTools maps={maps} mapId={record.id} onChange={scheduleDraft} api={canvasApi} layout={layout} theme={theme} onLayout={handleLayout} onTheme={handleTheme} />
        <MindMapCanvas
          sceneKey={record.id}
          data={record.mindMap}
          onReady={handleReady}
          onChange={scheduleDraft}
        />
      </div>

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

      {canvasApi && <CanvasNavigation api={canvasApi} />}
    </div>
  )
}
