import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MindMapInstance } from 'simple-mind-map'
import type { LocalMapRecord } from '../types/map'
import { otherTopics, pointsTo, references, topicUrl, topicsIn, type Topic } from '../mindmap/knowledge'
import { usePreference } from '../preferences'
import { NoteMarkdown } from './NoteMarkdown'

type Props = {
  api: MindMapInstance
  maps: LocalMapRecord[]
  mapId: string
  storageKey: string
  uid: unknown
  edit?: () => void
  jump?: (uid: string) => void
}

export function KnowledgePanel({ api, maps, mapId, storageKey, uid, edit, jump }: Props) {
  const [mode, setMode] = useState('详情')
  const [tree, setTree] = useState(() => api.renderer.renderTree!)
  const [reference, setReference] = useState('')
  const [answer, setAnswer] = useState(false)
  const [card, setCard] = useState(0)
  const [reviewOnly, setReviewOnly] = useState(false)
  const [marks, setMarks] = usePreference<Record<string, string>>('study:' + storageKey, {})
  const [stars, setStars] = usePreference<string[]>('bookmarks:' + storageKey, [])
  useEffect(() => {
    const refresh = () => setTree({ ...api.renderer.renderTree! })
    api.on('data_change', refresh)
    return () => api.off('data_change', refresh)
  }, [api])
  const own = useMemo(() => topicsIn(tree, mapId,
    maps.find(m => m.id === mapId)?.title || '当前导图'), [tree, maps, mapId])
  const others = useMemo(() => otherTopics(maps, mapId), [maps, mapId])
  const all = useMemo(() => [...own, ...others], [own, others])
  const node = own.find(t => t.uid === uid) ?? own[0]
  const parent = jump && own.find(t => t.uid === node.parentUid)
  const children = jump ? own.filter(t => t.parentUid === node.uid) : []
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (jump && mode === '详情') panel.current?.closest('.drawer-body')?.scrollTo(0, 0)
  }, [jump, mode, node.uid])
  const saved = stars.includes(node.uid)
  const cards = own.filter(t => (t.note || t.children.length) && (!reviewOnly || marks[t.uid] === '复习'))
  const current = cards[card % cards.length]
  const related = all.filter(t => pointsTo(node, t))
  const incoming = all.filter(t => pointsTo(t, node))
  const suggestions = node.tags.length ? all.filter(t => t !== node && !related.includes(t) &&
    t.tags.some(tag => node.tags.includes(tag))).slice(0, 5) : []

  function go(topic: Topic) {
    setReference('')
    if (topic.map !== mapId) {
      window.open(topicUrl(topic), '_blank', 'noopener,noreferrer')
      return
    }
    api.execCommand('GO_TARGET_NODE', topic.uid)
    jump?.(topic.uid)
    if (jump) setMode('详情')
  }
  function topicList(name: string, list: Topic[]) {
    if (!list.length) return null
    return <section><h3>{name}</h3>{list.map((topic, i) =>
      <button key={i} className="topic-link" onClick={() => go(topic)}>
        {topic.title}<small>{topic.map === mapId ? topic.path.at(-1) : topic.mapName + ' ↗'}</small>
      </button>)}</section>
  }
  function mark(value: string) {
    setMarks({ ...marks, [current.uid]: value })
    if (!reviewOnly || value === '复习') setCard(card + 1)
    setAnswer(false)
  }

  function checks() {
    const names = new Set<string>()
    const issues: { topic: Topic; reason: string }[] = []
    for (const topic of own) {
      const name = [...topic.path, topic.title].join('/')
      if (names.has(name)) issues.push({ topic, reason: '同级重名' })
      names.add(name)
      if (topic.title === '空白节点') issues.push({ topic, reason: '标题为空' })
      if (topic.links.some(id => !own.some(t => t.uid === id))) issues.push({ topic, reason: '缺少关联目标' })
      if (topic.url.includes('#map=') && !all.some(t => pointsTo({ ...topic, links: [], note: '' }, t))) {
        issues.push({ topic, reason: '找不到目标导图或节点' })
      }
      for (const ref of references(topic)) {
        const count = all.filter(t => t.title === ref || t.mapName + '/' + t.title === ref).length
        if (count !== 1) issues.push({ topic, reason: count ? '引用重名' : '引用不存在' })
      }
    }
    return <section><h3>{own.length} 个节点 · {issues.length} 处待检查</h3>
      {issues.map(({ topic, reason }, i) => <button key={i} className="topic-link"
        onClick={() => { go(topic); setMode('详情') }}>{topic.title}<small>{reason}</small></button>)}
    </section>
  }

  const targets = reference ? all.filter(t => t.title === reference || t.mapName + '/' + t.title === reference) : []
  return <div className="knowledge" ref={panel}>
    <div className="switch-row">{['详情', '收藏', '自测', '检查'].map(name =>
      <button key={name} aria-pressed={name === mode} onClick={() => setMode(name)}>{name}</button>)}</div>
    {mode === '详情' && <>
      {parent ? <button className="topic-parent" title="返回上级" onClick={() => go(parent)}>
        <ChevronLeft size={16} />{parent.title}
      </button> : <div className="topic-path">{node.path.join(' › ')}</div>}
      <div className="topic-heading"><strong>{node.title}</strong>
        <button title={saved ? '取消收藏知识点' : '收藏知识点'} aria-pressed={saved}
          onClick={() => setStars(saved ? stars.filter(id => id !== node.uid) : [node.uid, ...stars])}>{saved ? '★' : '☆'}</button>
      </div>
      {node.note && <NoteMarkdown source={node.note} onReference={name => {
        const hits = all.filter(t => t.title === name || t.mapName + '/' + t.title === name)
        if (hits.length === 1) go(hits[0])
        else setReference(name)
      }} />}
      {reference && (targets.length ? topicList('选择引用目标', targets) : <p>未找到「{reference}」</p>)}
      <div className="inline-actions">
        {edit && <button onClick={edit}>{node.note ? '编辑备注' : '添加备注'}</button>}
        {/^https?:\/\//i.test(node.url) && <a href={node.url} target="_blank" rel="noreferrer">打开资料 ↗</a>}
      </div>
      {children.length > 0 && <section><h3>子主题</h3>{children.map(child =>
        <button key={child.uid} className="topic-link" onClick={() => go(child)}>
          {child.title}<ChevronRight size={16} />
        </button>)}</section>}
      {topicList('相关知识', related)}
      {topicList('引用此处', incoming)}
      {topicList('相同标签', suggestions)}
    </>}
    {mode === '收藏' && (topicList('收藏的知识点', own.filter(t => stars.includes(t.uid))) ||
      <p className="small-empty">点知识点旁的星标即可收藏</p>)}
    {mode === '检查' && checks()}
    {mode === '自测' && <>
      <label><input type="checkbox" checked={reviewOnly} onChange={e => {
        setReviewOnly(e.target.checked); setCard(0); setAnswer(false)
      }} />仅看待复习</label>
      {current ? <section>
        <h3>{card % cards.length + 1} / {cards.length} · {marks[current.uid] || '未学习'}</h3>
        <strong>{current.title}</strong>
        {answer ? <>
          <NoteMarkdown source={current.note || current.children.map(text => '- ' + text).join('\n')} />
          <div className="inline-actions"><button onClick={() => mark('复习')}>待复习</button>
            <button onClick={() => mark('掌握')}>已掌握</button></div>
        </> : <div className="inline-actions"><button onClick={() => setAnswer(true)}>显示答案</button></div>}
      </section> : <p className="small-empty">{reviewOnly ? '暂无待复习内容' : '添加备注或子节点后即可自测'}</p>}
    </>}
  </div>
}
