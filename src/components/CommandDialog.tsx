import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { MindMapInstance } from 'simple-mind-map'
import { catalogNodes } from '../mindmap/catalog'

type Props = {
  api: MindMapInstance
  reading: boolean
  toggleReading: () => void
  close: () => void
  focus: (uid: string) => void
  history: () => void
  autoSync: boolean
  configured: boolean
  toggleSync: () => void
}

export function CommandDialog({ api, reading, toggleReading, close, focus, history, configured, autoSync, toggleSync }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [nodes] = useState(() => catalogNodes(api.renderer.renderTree!))
  const uid = api.renderer.activeNodeList[0]?.getData('uid')
  const actions: { name: string; run: () => void; type?: string }[] = [
    { name: reading ? '返回编辑' : '阅读模式', run: toggleReading },
    { name: '回到中心', run: () => api.renderer.root && api.renderer.moveNodeToCenter(api.renderer.root) },
    { name: '适应画布', run: () => api.view.fit() },
    { name: '展开全部', run: () => api.execCommand('EXPAND_ALL') },
    { name: '收起到一级', run: () => api.execCommand('UNEXPAND_TO_LEVEL', 1) },
    { name: '历史版本', run: history },
  ]
  if (uid) actions.unshift({ name: '专注当前分支', run: () => focus(String(uid)) })
  if (configured) actions.push({ name: (autoSync ? '关闭' : '开启') + '自动云同步', run: toggleSync })
  if (!reading) {
    for (const name of ['主题', '结构', '节点样式', '基础样式', '大纲', '详情']) {
      actions.push({ name, run: () => api.emit('open_panel', name) })
    }
    for (const [name, command] of [['撤销', 'BACK'], ['重做', 'FORWARD'], ['整理布局', 'RESET_LAYOUT']]) {
      actions.push({ name, run: () => api.execCommand(command) })
    }
  }
  const term = query.trim().toLowerCase()
  const matches = actions.filter(action => action.name.includes(term))
  if (term) {
    for (const node of nodes) {
      if (!node.uid || !node.search.includes(term)) continue
      matches.push({ name: node.title, type: node.path || '中心主题', run: () => api.execCommand('GO_TARGET_NODE', node.uid) })
      if (matches.length >= 60) break
    }
  }
  useEffect(() => { ref.current?.showModal() }, [])
  useEffect(() => { ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [index])
  function run(i: number) {
    if (!matches[i]) return
    close()
    matches[i].run()
  }
  return <dialog ref={ref} className="modal import-dialog command-dialog" aria-label="命令面板" onCancel={close}
    onKeyDown={event => {
      event.stopPropagation()
      if (event.nativeEvent.isComposing || !matches.length) return
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        // Enter must not also click the first focused button of a newly opened dialog.
        event.preventDefault()
        run(index)
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setIndex((index + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
      }
    }}>
    <div className="command-input"><Search size={18} />
      <input aria-label="搜索命令和节点" placeholder="搜索命令和节点" autoFocus value={query}
        onChange={event => { setIndex(0); setQuery(event.target.value) }} /><kbd>Esc</kbd></div>
    <div role="listbox" aria-label="搜索结果">{matches.map((item, i) =>
      <button role="option" key={i} aria-selected={index === i} onClick={() => run(i)}>
        <span>{item.name}</span><small>{item.type ?? '命令'}</small>
      </button>)}
      {!matches.length && <p className="small-empty">没有匹配的命令或节点</p>}
    </div>
  </dialog>
}
