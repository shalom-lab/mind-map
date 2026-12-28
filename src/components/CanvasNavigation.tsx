import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MindMapInstance } from 'simple-mind-map'
import { Shrink, Expand, Keyboard, LocateFixed, Minus, Plus, Presentation, Map as MapIcon, Search, Scan, X } from 'lucide-react'
import type { MindMapNode } from '../types/map'

const shortcuts = [
  ['搜索命令和节点', 'Ctrl / ⌘ + K'],
  ['保存导图', 'Ctrl / ⌘ + S'],
  ['添加子节点', 'Tab'], ['添加同级节点', 'Enter'], ['插入父节点', 'Shift + Tab'],
  ['展开或收起', '/'], ['上移或下移', 'Ctrl + ↑ / ↓'], ['添加概要', 'Ctrl + G'],
  ['仅删除当前节点', 'Shift + Backspace'], ['回到中心', 'Ctrl + Enter'],
  ['撤销 / 重做', 'Ctrl + Z / Y'], ['临时平移', '空格 + 拖动'],
]

function ShortcutDialog({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog className="modal narrow import-dialog shortcuts" ref={ref} aria-label="快捷键"
    onCancel={close} onKeyDown={event => event.stopPropagation()}>
    <header className="modal-header"><h2>快捷键</h2>
      <button className="icon-btn" aria-label="关闭快捷键" onClick={close}><X size={16} /></button>
    </header>
    {shortcuts.map(([name, key]) => <div className="property-row" key={name}>{name}<kbd>{key}</kbd></div>)}
  </dialog>
}

function branchDepth(node: MindMapNode | null): number {
  let depth = 0
  for (const child of node?.children ?? []) {
    depth = Math.max(depth, 1 + branchDepth(child))
  }
  return depth
}

function ExpansionLevel({ api }: { api: MindMapInstance }) {
  const [depth, setDepth] = useState(() => branchDepth(api.renderer.renderTree))
  useEffect(() => {
    const refresh = () => setDepth(branchDepth(api.renderer.renderTree))
    refresh()
    api.on('data_change', refresh)
    return () => api.off('data_change', refresh)
  }, [api])

  function expand(level: string) {
    api.execCommand('CLEAR_ACTIVE_NODE')
    if (level === 'all') api.execCommand('EXPAND_ALL')
    else api.execCommand('UNEXPAND_TO_LEVEL', Number(level))
  }

  if (depth < 2) return null
  return <select className="expand-level" aria-label="展开到指定层级" title="从中心主题向外展开"
    value="" onChange={event => expand(event.target.value)} onKeyDown={event => event.stopPropagation()}>
    <option value="" disabled>展开层级</option>
    {Array.from({ length: depth - 1 }, (_, index) =>
      <option key={index} value={index + 1}>展开到第 {index + 1} 级</option>)}
    <option value="all">展开全部</option>
  </select>
}

function Miniature({ api }: { api: MindMapInstance }) {
  const [preview, setPreview] = useState<{ url: string; box: Record<string,string> } | null>(null)
  useEffect(() => {
    let frame = 0
    const render = () => {
      const result = api.miniMap.calculationMiniMap(200,120)
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(result.svgHTML)
      setPreview({ url, box: result.viewBoxStyle })
    }
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(render) }
    update()
    const events = ['node_tree_render_end','view_data_change','resize']
    events.forEach(event => api.on(event,update))
    return () => { cancelAnimationFrame(frame); events.forEach(event => api.off(event,update)); api.miniMap.onMouseup() }
  },[api])
  return <div className="map-mini" aria-label="小地图" onPointerDown={e => {
    e.currentTarget.setPointerCapture(e.pointerId)
    if ((e.target as HTMLElement).classList.contains('mini-view')) api.miniMap.onViewBoxMousedown(e.nativeEvent)
    else api.miniMap.onMousedown(e.nativeEvent)
  }} onPointerMove={e => { api.miniMap.onMousemove(e.nativeEvent); api.miniMap.onViewBoxMousemove(e.nativeEvent) }}
    onLostPointerCapture={() => api.miniMap.onMouseup()}>
    {preview && <><img src={preview.url} draggable={false} alt="" /><div className="mini-view" style={preview.box} /></>}
  </div>
}

export function CanvasNavigation({ api, reading }: { api: MindMapInstance; reading: boolean }) {
  const subscribeScale = useCallback((notify: () => void) => {
    api.on('scale', notify)
    return () => api.off('scale', notify)
  }, [api])
  const scale = useSyncExternalStore(subscribeScale, () => api.view.scale)
  const [mini,setMini] = useState(false)
  const [find,setFind] = useState(false)
  const [query,setQuery] = useState('')
  const [replacement,setReplacement] = useState('')
  const [info,setInfo] = useState({currentIndex:-1,total:0})
  const [searched,setSearched] = useState('')
  const [full,setFull] = useState(false)
  const [showKeys, setShowKeys] = useState(false)
  const [error,setError] = useState('')
  useEffect(() => {
    const results = (data: unknown) => setInfo(data as typeof info)
    const fullscreen = () => setFull(!!document.fullscreenElement)
    api.on('search_info_change',results)
    document.addEventListener('fullscreenchange',fullscreen)
    return () => { api.off('search_info_change',results); document.removeEventListener('fullscreenchange',fullscreen) }
  },[api])
  const toggleFind = () => { setFind(!find); api.search.endSearch(); setSearched('') }
  return <footer className="editor-footer canvas-navigation">
    {mini && <Miniature api={api} />}
    {find && <form className="canvas-search" onKeyDown={e => { e.stopPropagation(); if(e.key === 'Escape') toggleFind() }}
      onSubmit={e => { e.preventDefault(); if(query) { api.search.search(query); setSearched(query) } }}>
      <label>查找<input autoFocus value={query} onChange={e => { setQuery(e.target.value); setSearched(''); api.search.endSearch() }} /></label>
      <button className="btn" disabled={!query}>查找下一个</button>
      <output>{searched && (info.total ? `${info.currentIndex+1} / ${info.total}` : '没有匹配节点')}</output>
      {!reading && <><label>替换为<input value={replacement} onChange={e => setReplacement(e.target.value)} /></label>
      <button type="button" className="btn" disabled={!searched || !info.total} onClick={() => api.search.replace(replacement,true)}>替换</button>
      <button type="button" className="btn" disabled={!searched || !info.total} onClick={() => api.search.replaceAll(replacement)}>全部替换</button></>}
    </form>}
    <button onClick={() => api.view.narrow()} aria-label="缩小"><Minus /></button><output>{Math.round(scale*100)}%</output>
    <button onClick={() => api.view.enlarge()} aria-label="放大"><Plus /></button>
    <button title="回到中心主题，保留当前缩放" onClick={() => {
      if (api.renderer.root) api.renderer.moveNodeToCenter(api.renderer.root, false)
    }}><LocateFixed />回到中心</button>
    <button onClick={() => api.view.fit()}><Scan />适应画布</button>
    <ExpansionLevel api={api} />
    <button aria-pressed={mini} onClick={() => { if (find) toggleFind(); setMini(!mini) }}><MapIcon />小地图</button>
    <button aria-pressed={find} onClick={() => { setMini(false); toggleFind() }}><Search />查找替换</button>
    <button onClick={() => { const task = full ? document.exitFullscreen() : document.querySelector('.editor')!.requestFullscreen()
      void task.catch(() => setError('浏览器未允许全屏')) }}>{full ? <Shrink /> : <Expand />}{full ? '退出全屏' : '全屏'}</button>
    <button onClick={() => api.demonstrate.enter()}><Presentation />演示</button>
    <button aria-label="快捷键" title="快捷键" onClick={() => setShowKeys(true)}><Keyboard /></button>
    {showKeys && <ShortcutDialog close={() => setShowKeys(false)} />}
    {error && <span role="status">{error}</span>}
  </footer>
}
