import { recordIconUsage } from '../mindmap/iconUsage'
import { NodeIconPicker } from './NodeIconPicker'
import { NoteMarkdown } from './NoteMarkdown'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MindMapInstance } from 'simple-mind-map'
import { catalogNodes } from '../mindmap/catalog'
import { otherTopics, topicsIn } from '../mindmap/knowledge'
import type { LocalMapRecord } from '../types/map'

const fields = { note: '备注', tag: '标签', hyperlink: '超链接', formula: '公式', icon: '节点图标' }
export type NodeFieldKey = keyof typeof fields
type Props = { api: MindMapInstance; field: NodeFieldKey; onClose: () => void; maps: LocalMapRecord[]; mapId: string }

function MapLinkPicker({ api, maps, mapId, onChange }: Pick<Props, 'api' | 'maps' | 'mapId'> & {
  onChange: (url: string) => void
}) {
  const [dest, setDest] = useState('')
  const [node, setNode] = useState('')
  const root = dest === mapId ? api.renderer.renderTree : maps.find(m => m.id === dest)?.mindMap.root
  const nodes = root ? catalogNodes(root).filter(item => item.uid) : []
  function choose(id: string, uid: string) {
    setDest(id)
    setNode(uid)
    const params = new URLSearchParams({ map: id })
    if (uid) params.set('node', uid)
    onChange(id ? location.origin + location.pathname + '#' + params : '')
  }
  return <div className="map-link-picker">
    <label className="field"><span>关联导图</span>
      <select value={dest} onChange={e => choose(e.target.value, '')}>
        <option value="">选择导图…</option>
        <option value={mapId}>当前导图</option>
        {maps.filter(m => m.id !== mapId).map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
      </select>
    </label>
    {dest && <label className="field"><span>跳转到</span>
      <select value={node} onChange={e => choose(dest, e.target.value)}>
        <option value="">中心主题</option>
        {nodes.slice(1).map(n => <option key={n.uid} value={n.uid}>{n.title}</option>)}
      </select>
    </label>}
  </div>
}

export function NodeField({ api, field, onClose, maps, mapId }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [target] = useState(() => api.renderer.activeNodeList[0])
  const [value, setValue] = useState<string>(() => {
    const raw = target?.getData(field)
    return Array.isArray(raw) ? raw.join('，') : String(raw ?? '')
  })
  const [icons,setIcons] = useState<string[]>(() => {
    const existing = target?.getData('icon')
    return Array.isArray(existing) ? [...existing] : []
  })
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(false)
  const noteInput = useRef<HTMLTextAreaElement>(null)
  const [cursor, setCursor] = useState(0)
  const query = field === 'note' && !preview ? /\[\[([^\]\n]*)$/.exec(value.slice(0, cursor)) : null
  const candidates = useMemo(() => field === 'note' ? [
    ...topicsIn(api.renderer.renderTree!, mapId, '当前导图'), ...otherTopics(maps, mapId),
  ].filter(item => item.map !== mapId || item.uid !== target?.getData('uid')) : [], [field, api, maps, mapId, target])
  const matches = query ? candidates.filter(t => t.title.toLowerCase().includes(query[1].toLowerCase())).slice(0, 6) : []
  useEffect(() => { ref.current?.showModal() }, [])
  const save = () => {
    const text = value.trim()
    if (field === 'hyperlink' && text) {
      try {
        if (!['http:', 'https:'].includes(new URL(text).protocol)) throw Error()
      } catch { setError('请输入完整的 http 或 https 地址。'); return }
    }
    const cmd = (name: string, ...args: unknown[]) => api.execCommand(name, ...args)
    if (field === 'tag') cmd('SET_NODE_TAG', target, text.split(/[,，]/).map(s => s.trim()).filter(Boolean))
    if (field === 'note') cmd('SET_NODE_NOTE', target, text ? value : '')
    if (field === 'hyperlink') cmd('SET_NODE_HYPERLINK', target, text)
    if (field === 'formula') cmd('INSERT_FORMULA', text, [target])
    if (field === 'icon' && target) {
      const before = target.getData('icon')
      const added = icons.filter(id => !Array.isArray(before) || !before.includes(id))
      cmd('SET_NODE_ICON', target, icons)
      recordIconUsage(added)
    }
    onClose()
  }
  return <dialog ref={ref} className={field === 'icon' ? "modal import-dialog icon-dialog" : "modal import-dialog"} onCancel={onClose} onKeyDown={e => e.stopPropagation()}>
    <form onSubmit={e => { e.preventDefault(); save() }}>
      <header className="modal-header"><h2>{fields[field]}</h2>
        {field === 'note' && <div className="note-switch" role="group" aria-label="备注模式">
          <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>编辑</button>
          <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>预览</button>
        </div>}
      </header>
      {field === 'hyperlink' && <MapLinkPicker api={api} maps={maps} mapId={mapId} onChange={setValue} />}
      {field === 'icon' ? <NodeIconPicker icons={icons} onChange={setIcons} /> :
        field === 'note' ? <>
          <textarea ref={noteInput} className="note-editor" aria-label="备注内容" autoFocus hidden={preview}
            placeholder={'支持 Markdown\n\n## 重点\n- **概念** 和例子\n- [ ] 待复习'}
            value={value} onSelect={e => setCursor(e.currentTarget.selectionStart)}
            onChange={e => { setValue(e.target.value); setCursor(e.target.selectionStart) }} />
          {query && matches.length > 0 && <div className="wiki-results">{matches.map((item, i) =>
            <button type="button" key={i} onClick={() => {
              const name = item.map === mapId ? item.title : item.mapName + '/' + item.title
              const prefix = value.slice(0, query.index) + '[[' + name + ']]'
              setValue(prefix + value.slice(cursor).replace(/^\]\]/, ''))
              setCursor(prefix.length)
              requestAnimationFrame(() => {
                noteInput.current?.focus()
                noteInput.current?.setSelectionRange(prefix.length, prefix.length)
              })
            }}>{item.title}<small>{item.mapName}</small></button>)}</div>}
          {preview && <div className="note-editor note-preview">
            {value.trim() ? <NoteMarkdown source={value} /> : <span className="muted">还没有备注内容</span>}
          </div>}
        </> :
        <label className="field"><span>{{tag:'多个标签用逗号分隔', hyperlink:'链接地址', formula:'LaTeX 表达式'}[field]}</span>
          <textarea rows={2} autoFocus value={value} onChange={e => setValue(e.target.value)} />
        </label>}
      {error && <p role="alert">{error}</p>}
      <footer className="modal-footer">
        {field === 'note' && <small className="spacer muted">Markdown · 输入 [[ 引用知识点</small>}
        <button type="button" className="btn" onClick={onClose}>取消</button>
        <button className="btn primary" disabled={field === 'formula' && !value.trim()}>确定</button></footer>
    </form>
  </dialog>
}
