import { useEffect, useRef, useState } from 'react'
import { BookOpen, GraduationCap, CalendarDays, Network, X } from 'lucide-react'
import { emptyFullData, type MindMapFullData } from '../types/map'

const templates = [
  { title: '学习笔记', icon: GraduationCap, theme: 'iris', layout: 'mindMap',
    topics: [['核心概念', '定义', '适用条件'], ['理解与应用', '一个例子', '常见误区'], ['复习', '自测问题', '参考资料']] },
  { title: '读书笔记', icon: BookOpen, theme: 'apricot', layout: 'logicalStructure',
    topics: [['作者观点', '核心问题', '主要论据'], ['我的思考', '赞同与质疑', '联系实际'], ['值得回顾', '摘录与页码', '下一步行动']] },
  { title: '项目规划', icon: CalendarDays, theme: 'lagoon', layout: 'timeline2',
    topics: [['启动', '目标与范围', '负责人'], ['执行', '里程碑', '风险与应对'], ['交付', '验收标准', '复盘']] },
  { title: '知识图谱', icon: Network, theme: 'denim', layout: 'mindMap',
    topics: [['概念', '术语与定义', '前置知识'], ['关系', '组成部分', '作用机制'], ['实践', '使用场景', '反例'], ['证据', '原文出处', '待核实问题']] },
]

export function TemplateDialog({ create, close }: {
  create: (name: string, data: MindMapFullData) => Promise<void>
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  async function choose(template: typeof templates[number]) {
    setBusy(true)
    const data = emptyFullData(template.title)
    data.layout = template.layout
    data.theme = { template: 'studio-' + template.theme, config: {} }
    data.root.children = template.topics.map(([text, ...items]) => ({
      data: { text }, children: items.map(item => ({ data: { text: item }, children: [] })),
    }))
    try { await create(template.title, data) }
    catch { setBusy(false); setError('新建失败，请检查浏览器存储空间。') }
  }
  return <dialog className="modal import-dialog" ref={ref} aria-label="从模板新建" onCancel={close}>
    <header className="modal-header"><h2>从模板新建</h2><button className="icon-btn" onClick={close} aria-label="关闭模板"><X size={16} /></button></header>
    <div className="template-grid">{templates.map(template =>
      <button key={template.title} disabled={busy} onClick={() => void choose(template)}>
        <template.icon size={21} /><strong>{template.title}</strong><small>{template.topics.map(row => row[0]).join(' · ')}</small>
      </button>)}</div>
    {error && <p role="alert">{error}</p>}
  </dialog>
}
