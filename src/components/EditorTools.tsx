import { Hand, BoxSelect, Undo2, Redo2, Copy, Scissors, Clipboard, ArrowUp, ArrowDown, Plus, CornerDownRight, Trash2, Paintbrush, Image as ImageIcon, Link, StickyNote, Tags, Smile, Sigma, Braces, GitMerge, SquareDashed, UnfoldVertical, FoldVertical, Scan, FileInput, ListOrdered, ListChecks, Focus, BookOpen, Minus, CornerLeftUp } from 'lucide-react'
import { usePreference } from '../preferences'
import { EditableOutline } from './EditableOutline'
import { ColorField } from './StyleControls'
import { FrameDialog } from './FrameDialog'
import { BaseStyles } from './BaseStyles'
import { StyleGallery } from './StyleGallery'
import { TextToolbar } from './TextToolbar'
import { Eraser, X, ChevronDown, NotebookPen, SwatchBook, Network, ListTree, Type, SlidersHorizontal } from 'lucide-react'
import { NodeField, type NodeFieldKey } from './NodeField'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { MindMapInstance, RenderNode } from 'simple-mind-map'
import { setMarker } from '../mindmap/nodeMarkers'
import { KnowledgePanel } from './KnowledgePanel'
import type { LocalMapRecord, MindMapNode } from '../types/map'

const MarkdownBranchDialog = lazy(() => import('./MarkdownBranchDialog'))

type Props = {
  maps: LocalMapRecord[]
  mapId: string
  storageKey: string
  onFocus: (uid: string) => void
  api: MindMapInstance | null
  layout: string
  theme: string
  onChange: () => void
  onLayout: (value: string) => void
  onTheme: (value: string) => void
}

const icons: Record<string, typeof Hand> = {
  拖动: Hand, 框选: BoxSelect, 撤销: Undo2, 重做: Redo2, 复制: Copy, 剪切: Scissors, 粘贴: Clipboard,
  同级节点: Plus, 子节点: CornerDownRight, 父节点: CornerLeftUp, 删除: Trash2, 格式刷: Paintbrush, 图片: ImageIcon,
  超链接: Link, 备注: StickyNote, 标签: Tags, 图标: Smile, 公式: Sigma, 概要: Braces, 关联线: GitMerge, 外框: SquareDashed,
  上移节点: ArrowUp, 下移节点: ArrowDown, 添加概要: Braces, 删除节点: Trash2, 仅删除当前节点: Minus,
  清除节点样式: Eraser, 复制节点: Copy, 剪切节点: Scissors, 粘贴节点: Clipboard,
  展开全部: UnfoldVertical, 收起全部: FoldVertical, 适应画布: Scan, 添加Markdown: FileInput,
  添加待办: ListChecks, 移除待办: ListChecks, 子节点编号: ListOrdered, 取消编号: ListOrdered, 链接到节点: Link,
  专注分支: Focus, 查看详情: BookOpen,
}
function ToolIcon({ label }: { label: string }) {
  const Icon = icons[label]
  return <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
}

const panels = ['节点样式', '基础样式', '主题', '结构', '大纲', '详情'] as const
const panelIcons = { 节点样式: Type, 基础样式: SlidersHorizontal, 主题: SwatchBook, 结构: Network, 大纲: ListTree, 详情: NotebookPen }
type Panel = typeof panels[number]
const nodeCommands = [
  ['同级节点', 'INSERT_NODE'], ['子节点', 'INSERT_CHILD_NODE'], ['父节点', 'INSERT_PARENT_NODE'],
  ['上移节点', 'UP_NODE'], ['下移节点', 'DOWN_NODE'], ['添加概要', 'ADD_GENERALIZATION'],
  ['删除节点', 'REMOVE_NODE'], ['仅删除当前节点', 'REMOVE_CURRENT_NODE'],
  ['清除节点样式', 'REMOVE_CUSTOM_STYLES'],
]

export function EditorTools({ api, layout, theme, onChange, onLayout, onTheme, maps, mapId, storageKey, onFocus }: Props) {
  const [boxSelect, setBoxSelect] = useState(false)
  const [extra, setExtra] = useState(false)
  const [drawerWidth, saveDrawerWidth] = usePreference('drawerWidth', 292)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [, setVersion] = useState(0)
  const selected = !!api?.renderer.activeNodeList.length
  const [menu, setMenu] = useState<{ x: number; y: number; node: boolean } | null>(null)
  const [outline, setOutline] = useState<MindMapNode | null>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [hint, setHint] = useState('')
  const [frameDialog, setFrameDialog] = useState(false)
  const [markdownTarget, setMarkdownTarget] = useState<RenderNode | null>(null)
  const activeNode = api?.renderer.activeNodeList[0]
  const activeUid = activeNode?.getData('uid')
  const outlineRef = useRef<HTMLUListElement>(null)
  const [painting, setPainting] = useState(false)
  useEffect(() => {
    if (!api) return
    const start = () => { setPainting(true); setHint('点击目标节点应用格式，按 Esc 结束') }
    const end = () => { setPainting(false); setHint('') }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && api.painter.isInPainter) api.painter.onEndPainter()
    }
    api.on('painter_start', start)
    api.on('painter_end', end)
    window.addEventListener('keydown', escape)
    return () => {
      api.off('painter_start', start)
      api.off('painter_end', end)
      window.removeEventListener('keydown', escape)
    }
  }, [api])


  useEffect(() => {
    if (!api) return
    const active = () => setVersion(v => v + 1)
    const openPanel = (name: unknown) => {
      if (panels.includes(name as Panel)) setPanel(name as Panel)
    }
    const open = (event: unknown, node: boolean) => {
      if (!(event instanceof MouseEvent)) return
      event.preventDefault()
      setMenu({ x: event.clientX, y: event.clientY, node })
    }
    const onNode = (event: unknown) => open(event, true)
    const onCanvas = (event: unknown) => {
      if (!api.select.hasSelectRange()) open(event, false)
    }
    const clipboardNotice = (message: unknown) => setHint(String(message))
    active()
    api.on('outer_frame_active', active)
    api.on('outer_frame_deactivate', active)
    api.on('clipboard_notice', clipboardNotice)
    api.on('data_change', active)
    api.on('node_active', active)
    api.on('open_panel', openPanel)
    api.on('node_contextmenu', onNode)
    api.on('contextmenu', onCanvas)
    return () => {
      api.off('outer_frame_active', active)
      api.off('outer_frame_deactivate', active)
      api.off('clipboard_notice', clipboardNotice)
      api.off('data_change', active)
      api.off('node_active', active)
      api.off('open_panel', openPanel)
      api.off('node_contextmenu', onNode)
      api.off('contextmenu', onCanvas)
    }
  }, [api])

  useEffect(() => {
    if (!api || panel !== '大纲') return
    const refresh = () => setOutline(api.getData() as MindMapNode)
    refresh()
    api.on('data_change', refresh)
    return () => api.off('data_change', refresh)
  }, [api, panel])

  useEffect(() => {
    if (activeUid && panel === '大纲') {
      outlineRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
    }
  }, [activeUid, panel, outline?.data.uid])

  useEffect(() => {
    if (!menu) return
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null)
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  useEffect(() => {
    if (!hint) return
    const timeout = window.setTimeout(() => setHint(''), 4500)
    return () => window.clearTimeout(timeout)
  }, [hint])
  const switchMode = (next: boolean) => {
    api?.painter.onEndPainter()
    api?.updateConfig({ useLeftKeySelectionRightKeyDrag: next })
    setBoxSelect(next)
    setHint(next ? '在画布空白处按住左键拖动，框选多个节点' : '拖动节点或空白处平移画布；Alt + 拖动可移动节点')
  }
  const copy = () => {
    api?.renderer.copy()
    setHint('已复制节点。选中目标节点后粘贴。')
  }
  useEffect(() => {
    if (!panel) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setPanel(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [panel])
  const [field, setField] = useState<NodeFieldKey | null>(null)
  const node = () => api?.renderer.activeNodeList[0]
  const command = (name: string, ...args: unknown[]) => api?.execCommand(name, ...args)
  const insertImage = async (file?: File) => {
    const target = node()
    if (!file || !target) return
    const reader = new FileReader()
    reader.onload = async () => {
      const img = new Image()
      img.src = String(reader.result)
      try {
        await img.decode()
        if (api?.renderer.activeNodeList.includes(target)) command('SET_NODE_IMAGE', target, {
          url: img.src, title: file.name, width: img.naturalWidth, height: img.naturalHeight,
        })
      } catch { setHint('图片读取失败') }
    }
    reader.onerror = () => setHint('图片读取失败')
    reader.readAsDataURL(file)
  }
  const action = (label: string, fn: () => void, needsNode = true) =>
    <button key={label} className="btn" disabled={!api || (needsNode && !selected)}
      onClick={() => { setMenu(null); setHint(''); fn() }}><ToolIcon label={label} />{label}</button>

  const markdownButton = (compact: boolean) => (
    <button type="button" className="btn" disabled={!api || activeNode?.isGeneralization || api.renderer.activeNodeList.length > 1}
      title={activeNode ? '将 Markdown 添加到单个选中节点下' : '将 Markdown 添加到中心主题下'}
      onClick={() => {
        setMenu(null)
        setMarkdownTarget(activeNode ?? api?.renderer.root ?? null)
      }}>
      <ToolIcon label="添加Markdown" />{compact ? 'Markdown' : '添加 Markdown'}
    </button>
  )

  return <>
    <div className="map-tools" role="toolbar" aria-label="导图编辑工具">
      <div className="tool-group mode-group" role="group" aria-label="鼠标模式">
        <button className="btn" aria-pressed={!boxSelect} disabled={!api} onClick={() => switchMode(false)} title="拖动节点或空白处平移；Alt + 拖动移动节点"><ToolIcon label="拖动" />拖动</button>
        <button className="btn" aria-pressed={boxSelect} disabled={!api} onClick={() => switchMode(true)} title="左键拖动框选；按住空格拖动可临时平移"><ToolIcon label="框选" />框选</button>
      </div>
      <div className="tool-group" role="group" aria-label="编辑">
      {action('撤销', () => command('BACK'), false)}{action('重做', () => command('FORWARD'), false)}
      {action('复制', copy)}{action('剪切', () => api?.renderer.cut())}{action('粘贴', () => void api?.renderer.paste())}
      </div>
      <div className="tool-group" role="group" aria-label="节点">
      {action('同级节点', () => command('INSERT_NODE'))}{action('子节点', () => command('INSERT_CHILD_NODE'))}
      {markdownButton(true)}
      {action('删除', () => command('REMOVE_NODE'))}
      </div>
      <div className="tool-group" role="group" aria-label="节点内容与样式">
      <button type="button" className="btn painter-tool" disabled={!painting && !selected} aria-pressed={painting}
        title={painting ? '退出格式刷（Esc）' : '复制选中节点的样式'}
        onClick={() => painting ? api?.painter.onEndPainter() : api?.painter.startPainter()}>
        <ToolIcon label="格式刷" />格式刷
      </button>
      <button className="btn" disabled={!selected} onClick={() => { setHint(''); imageInput.current?.click() }}>
        <ToolIcon label="图片" />图片
      </button>
      <input hidden ref={imageInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={e => {
        void insertImage(e.target.files?.[0]); e.target.value = ''
      }} />
      {action('超链接', () => setField('hyperlink'))}{action('备注', () => setField('note'))}{action('标签', () => setField('tag'))}
      {action('图标', () => setField('icon'))}
      <button className="btn" aria-expanded={extra} onClick={() => setExtra(!extra)}><ChevronDown size={18} />更多</button>
      </div>
      {extra && <div className="tool-group extra-tools" role="group" aria-label="更多工具">
      {action('公式', () => setField('formula'))}
      {action('概要', () => command('ADD_GENERALIZATION'))}
      {action('关联线', () => { api?.associativeLine.createLineFromActiveNode(); setHint('点击目标节点连接') })}
      <button type="button" className="btn" title="选择分支添加外框，或选中已有外框修改样式"
        disabled={!api || (!api.outerFrame.getActiveOuterFrame() && !api.renderer.activeNodeList.some(n => !n.isRoot && !n.isGeneralization))}
        onClick={() => setFrameDialog(true)}><ToolIcon label="外框" />外框</button>
      </div>}
    </div>
    <div className="canvas-feedback" role="status">{hint || ((api?.renderer.activeNodeList.length ?? 0) > 1 ? `已选中 ${api?.renderer.activeNodeList.length} 个节点` : '')}</div>
    {api && <TextToolbar api={api} />}
    {markdownTarget && api && <Suspense fallback={<div className="canvas-feedback" role="status">正在打开…</div>}>
      <MarkdownBranchDialog api={api} target={markdownTarget} onClose={() => setMarkdownTarget(null)}
        onAdded={count => {
          setMarkdownTarget(null)
          setHint(`已添加 ${count} 个分支，可撤销`)
        }} />
    </Suspense>}
    {frameDialog && api && <FrameDialog api={api} onClose={() => setFrameDialog(false)} />}
    {field && api && <NodeField field={field} api={api} maps={maps} mapId={mapId} onClose={() => setField(null)} />}
    <nav className="map-rail" aria-label="编辑面板">{panels.map(p => {
      const Icon = panelIcons[p]
      return <button key={p} aria-expanded={panel === p} aria-controls={panel === p ? 'editor-drawer' : undefined}
        aria-pressed={panel === p} onClick={() => setPanel(panel === p ? null : p)}><Icon size={17} />{p}</button>
    })}</nav>
    {panel && <aside className="map-panel" id="editor-drawer" aria-label={panel}
      style={{ '--drawer-width': drawerWidth + 'px' } as React.CSSProperties}>
      <div className="drawer-resizer" role="separator" aria-label="调整面板宽度" aria-orientation="vertical"
        onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={event => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const edge = event.currentTarget.parentElement!.getBoundingClientRect().right
          saveDrawerWidth(Math.min(510, Math.max(260, Math.round(edge - event.clientX))))
        }} />
      <header><strong>{panel}</strong>
      <button aria-label="关闭面板" onClick={() => setPanel(null)}><X size={16} /></button></header>
      <div className="drawer-body" key={panel}>
      {panel === '详情' && api && <KnowledgePanel api={api} maps={maps} mapId={mapId} storageKey={storageKey} uid={activeUid}
        edit={() => {
          if (!activeNode) api.renderer.root?.active()
          setField('note')
        }} />}
      {(panel === '主题' || panel === '结构') && <StyleGallery kind={panel} theme={theme} layout={layout}
        onLayout={onLayout} onTheme={onTheme} />}
      {panel === '大纲' && outline && api && <ul ref={outlineRef} className="editable-outline">
        <EditableOutline node={outline} api={api} activeUid={activeUid} />
      </ul>}
      {panel === '基础样式' && api && <BaseStyles key={theme} api={api} onChange={onChange} />}
      {panel === '节点样式' && (selected ? <div className="style-inspector">
        <section className="property-section"><h3>文字</h3>
          <ColorField label="文字颜色" value={String(node()?.getStyle('color') || '#222222')}
            onChange={value => command('SET_NODE_STYLE', node(), 'color', value)} />
          <div className="property-row"><span>字重</span><div className="weight-control" role="group" aria-label="字重">
            {['normal','bold'].map(weight => <button type="button" key={weight}
              aria-pressed={(node()?.getStyle('fontWeight') === 'bold' ? 'bold' : 'normal') === weight}
              onClick={() => command('SET_NODE_STYLE', node(), 'fontWeight', weight)}>{weight === 'bold' ? '加粗' : '常规'}</button>)}
          </div></div>
        </section>
        <section className="property-section"><h3>节点外观</h3>
          {(['fillColor', 'borderColor'] as const).map((prop,i) => <ColorField key={prop} label={['填充颜色','边框颜色'][i]!}
            value={String(node()?.getStyle(prop) || 'transparent')} onChange={value => command('SET_NODE_STYLE', node(), prop, value)} />)}
        </section>
        <button type="button" className="reset-node-style" onClick={() => command('REMOVE_CUSTOM_STYLES')}><Eraser size={15} />恢复主题样式</button>
      </div> : <p>选择一个节点以编辑样式。</p>)}
      </div>
    </aside>}
    {menu && <div className="map-menu" ref={menuRef} aria-label="画布操作菜单" style={{
      left: Math.max(0, Math.min(menu.x, window.innerWidth - 192)),
      top: Math.max(0, Math.min(menu.y, window.innerHeight - Math.min(menu.node ? 540 : 92, window.innerHeight) - 5)),
    }}>
      {menu.node && <>
        {activeNode && !activeNode.isRoot && !activeNode.isGeneralization &&
          action('专注分支', () => onFocus(String(activeUid)))}
        {action('查看详情', () => setPanel('详情'))}
        <hr />
        {nodeCommands.slice(0, 3).map(([label, cmd]) => action(label, () => command(cmd)))}
        {markdownButton(false)}
        {activeNode && api && !activeNode.isGeneralization && <>
          {action(typeof activeNode.getData('taskDone') === 'boolean' ? '移除待办' : '添加待办', () =>
            setMarker(api, activeNode, { taskDone: typeof activeNode.getData('taskDone') === 'boolean' ? undefined : false }))}
          {action(activeNode.getData('numberChildren') ? '取消编号' : '子节点编号', () =>
            setMarker(api, activeNode, { numberChildren: !activeNode.getData('numberChildren') }))}
          {action('链接到节点', () => setField('hyperlink'))}
        </>}
        <hr />
        {nodeCommands.slice(3, 6).map(([label, cmd]) => action(label, () => command(cmd)))}
        <hr />
        {action('复制节点', copy)}{action('剪切节点', () => api?.renderer.cut())}
        {action('粘贴节点', () => void api?.renderer.paste())}
        <hr />
        {nodeCommands.slice(6).map(([label, cmd]) => action(label, () => command(cmd)))}
        <hr />
      </>}
      {action('展开全部', () => command('EXPAND_ALL'), false)}
      {action('收起全部', () => command('UNEXPAND_ALL'), false)}
      {action('适应画布', () => api?.view.fit(), false)}
    </div>}
  </>
}
