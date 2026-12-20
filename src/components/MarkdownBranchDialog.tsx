import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import type { MindMapInstance, RenderNode } from 'simple-mind-map'
import { markdownBranches } from '../mindmap/importMap'
import type { MindMapNode } from '../types/map'
import { titleFromNode } from '../types/map'

type Props = {
  api: MindMapInstance
  target: RenderNode
  onClose: () => void
  onAdded: (count: number) => void
}

function parseBranches(source: string) {
  if (!source.trim()) return { branches: [], error: '' }
  try {
    return { branches: markdownBranches(source), error: '' }
  } catch {
    return { branches: [], error: '没有可添加的内容，请检查标题或列表。' }
  }
}

// The bulk-insert command treats every label as HTML when RichText is enabled.
function asRichText(nodes: MindMapNode[]): MindMapNode[] {
  const paragraph = document.createElement('p')
  return nodes.map(node => {
    paragraph.textContent = node.data.text
    const text = node.data.richText ? node.data.text : paragraph.outerHTML.replace(/\r?\n/g, '</p><p>')
    return { data: { ...node.data, text, richText: true }, children: node.children?.length ? asRichText(node.children) : [] }
  })
}

export default function MarkdownBranchDialog({ api, target, onClose, onAdded }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const preview = useDeferredValue(source)
  const parsed = useMemo(() => parseBranches(preview), [preview])
  const pending = reading || preview !== source
  const targetLabel = useMemo(() => {
    const text = String(target.getData('text') ?? '')
    if (!target.getData('richText')) return text
    const template = document.createElement('template')
    template.innerHTML = text
    return template.content.textContent?.trim()
  }, [target])

  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector('textarea')?.focus()
  }, [])

  async function readFile(file: File) {
    if (!/\.(md|markdown)$/i.test(file.name)) {
      setError('请选择 .md 或 .markdown 文件。')
      return
    }
    setReading(true)
    setError('')
    try {
      const text = await file.text()
      if (!text.trim()) setError('文件内容为空，请重新选择。')
      else setSource(text)
    } catch {
      setError('文件读取失败，请重新选择或直接粘贴内容。')
    } finally {
      setReading(false)
    }
  }

  function add() {
    if (pending || error || !parsed.branches.length) return
    const parent = api.renderer.findNodeByUid(target.getData('uid'))
    if (!parent || parent.isGeneralization) {
      setError('找不到目标节点，请重新选择。')
      return
    }
    const branches = asRichText(parsed.branches)
    const firstUid = crypto.randomUUID()
    branches[0].data.uid = firstUid
    // Bulk insertion selects every descendant. Focus only the first new branch.
    const focusBranch = () => {
      api.off('node_tree_render_end', focusBranch)
      const first = api.renderer.findNodeByUid(firstUid)
      if (!first) return
      api.execCommand('CLEAR_ACTIVE_NODE')
      first.active()
      api.renderer.moveNodeToCenter(first, false)
    }
    api.on('node_tree_render_end', focusBranch)
    try {
      api.execCommand('INSERT_MULTI_CHILD_NODE', [parent], branches)
    } catch {
      api.off('node_tree_render_end', focusBranch)
      setError('未能添加分支，请检查内容后重试。')
      return
    }
    onAdded(branches.length)
  }

  return <dialog ref={dialog} className="modal import-dialog markdown-branch" aria-labelledby="branch-title"
    onCancel={onClose} onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()}>
    <form onSubmit={event => { event.preventDefault(); add() }}>
      <header className="modal-header">
        <h2 id="branch-title">添加 Markdown</h2>
        <button type="button" className="btn" disabled={reading} onClick={() => fileInput.current?.click()}>
          <FileUp size={14} />{reading ? '读取中…' : '选择文件'}
        </button>
        <input hidden type="file" ref={fileInput} accept=".md,.markdown" onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void readFile(file)
        }} />
      </header>
      <p className="branch-target">添加到 <strong title={targetLabel || '空白节点'}>{targetLabel || '空白节点'}</strong> 下方</p>
      <textarea rows={9} aria-label="Markdown 内容" value={source} disabled={reading}
        placeholder={'在这里粘贴 Markdown，或选择文件\n\n## 机器学习\n- 监督学习\n- 无监督学习\n## 深度学习'}
        onChange={event => { setSource(event.target.value); setError('') }} />
      <div className="branch-summary" role="status">
        {error || parsed.error ? <span className="branch-error">{error || parsed.error}</span> :
          parsed.branches.length ? <>将添加 {parsed.branches.length} 个分支 · {parsed.branches.slice(0, 3).map(titleFromNode).join('、')}</> :
          '标题和缩进列表会转换为节点层级'}
      </div>
      <footer className="modal-footer">
        <button type="button" className="btn" onClick={onClose}>取消</button>
        <button className="btn primary" disabled={pending || !!error || !parsed.branches.length}>添加分支</button>
      </footer>
    </form>
  </dialog>
}
