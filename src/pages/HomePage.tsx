import { MapPreview } from '../components/MapPreview'
import { useDeferredValue, useMemo, useState } from 'react'
import { FileUp, GitBranch, LayoutTemplate, Pencil, Plus, RefreshCw, Search, Settings, Share2, Star, Trash2 } from 'lucide-react'
import { catalogNodes } from '../mindmap/catalog'
import { readPreference } from '../preferences'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { RenameModal } from '../components/RenameModal'
import { ShareDialog } from '../components/ShareDialog'
import { isConfigured, repositoryKey } from '../github/storage'
import type { GithubSettings } from '../github/types'
import type { LocalMapRecord } from '../types/map'

interface Props {
  settings: GithubSettings
  maps: LocalMapRecord[]
  busy: boolean
  onImport: () => void
  onNew: () => void
  onTemplates: () => void
  onDeleted: () => void
  onOpen: (id: string, uid?: string) => void
  onRename: (record: LocalMapRecord, title: string) => Promise<void>
  onDelete: (record: LocalMapRecord) => Promise<void>
  onRefresh: () => void
  onOpenSettings: () => void
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso || '—'
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function HomePage({
  settings,
  maps,
  busy,
  onImport,
  onNew,
  onTemplates,
  onDeleted,
  onOpen,
  onRename,
  onDelete,
  onRefresh,
  onOpenSettings,
}: Props) {
  const configured = useMemo(() => isConfigured(settings), [settings])
  const [query, setQuery] = useState('')
  const search = useDeferredValue(query.trim().toLowerCase())
  const [tag, setTag] = useState('')
  const [onlyStars, setOnlyStars] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [order, setOrder] = useState('最近修改')
  const [recent] = useState(() => readPreference<string[]>('recent:' + repositoryKey(settings), []))
  const starKey = 'mind-map.stars:' + repositoryKey(settings)
  const [stars, setStars] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(starKey) || '[]')) }
    catch { return new Set() }
  })
  function toggleStar(id: string) {
    const next = new Set(stars)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setStars(next)
    try { localStorage.setItem(starKey, JSON.stringify([...next])) } catch { /* Session-only preference. */ }
  }
  const [pendingDelete, setPendingDelete] = useState<LocalMapRecord | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [renaming, setRenaming] = useState<LocalMapRecord | null>(null)
  const [renameBusy, setRenameBusy] = useState(false)

  const catalog = useMemo(() => maps.map(item => {
    const nodes = catalogNodes(item.mindMap.root)
    const tags = [...new Set(nodes.flatMap(node => node.tags))]
    return { item, nodes, tags }
  }), [maps])
  const tags = useMemo(() => [...new Set(catalog.flatMap(row => row.tags))].sort(), [catalog])
  const matching = useMemo(() => catalog.flatMap(({ item, nodes, tags }) => {
    if ((onlyStars && !stars.has(item.id)) || (tag && !tags.includes(tag))) return []
    const titleMatches = item.title.toLowerCase().includes(search)
    const hit = titleMatches ? undefined : nodes.find(node => node.search.includes(search))
    return titleMatches || hit ? [{ item, hit, tags }] : []
  }), [catalog, search, tag, stars, onlyStars])
  const visible = useMemo(() => {
    if (order !== '最近访问') return matching
    const ranks = new Map(recent.map((id, index) => [id, index]))
    return [...matching].sort((a, b) =>
      (ranks.get(a.item.id) ?? recent.length) - (ranks.get(b.item.id) ?? recent.length))
  }, [matching, order, recent])

  const unsynced = maps.filter((m) => m.dirty || !m.path).length

  return (
    <div className="page">
      <header className="page-header">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={36} height={36} />
          <div>
            <h1>思维导图</h1>
            <p className="sub">{configured ? settings.repo : '自动保存到本机'}</p>
          </div>
        </div>
        <div className="header-actions">
          {configured && <a className="btn ghost" href={'https://github.com/' + settings.repo.trim()}
            target="_blank" rel="noreferrer" title="在 GitHub 打开数据仓" aria-label="打开 GitHub 数据仓">
            <GitBranch size={17} />
          </a>}
          <button type="button" className="btn ghost" title="刷新导图列表" aria-label="刷新" onClick={onRefresh} disabled={busy}>
            <RefreshCw size={17} className={busy ? 'refreshing' : undefined} />
          </button>
          <button type="button" className="btn ghost" title="分享应用" aria-label="分享应用" onClick={() => setSharing(true)}>
            <Share2 size={17} />
          </button>
          <button type="button" className="btn ghost" title="设置 GitHub 同步" aria-label="设置" onClick={onOpenSettings}>
            <Settings size={17} />
          </button>
        </div>
      </header>

      <div className="library-heading">
        <h2>我的导图{maps.length > 0 && <span>{maps.length}</span>}</h2>
        <div className="library-actions">
          <button type="button" className="btn" onClick={onImport}><FileUp size={15} />导入</button>
          <button type="button" className="btn" onClick={onTemplates}><LayoutTemplate size={15} />模板</button>
          {(maps.length > 0 || busy) && <button type="button" className="btn primary" onClick={onNew}>
            <Plus size={16} />新建导图
          </button>}
        </div>
      </div>

      {configured && unsynced > 0 && (
        <div className="banner warn callout">
          {unsynced} 张导图待同步，打开后点击「保存」即可同步。
        </div>
      )}

      {maps.length > 0 && <div className="toolbar-row">
        <label className="search">
          <Search size={16} />
          <input type="search" placeholder="搜索标题、节点、备注和标签" aria-label="搜索导图"
            value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <button className="btn favorite-filter" aria-pressed={onlyStars} onClick={() => setOnlyStars(!onlyStars)}>
          <Star size={14} fill={onlyStars ? 'currentColor' : 'none'} />收藏
        </button>
        <select aria-label="浏览顺序" value={order} onChange={e => setOrder(e.target.value)}>
          <option>最近修改</option><option>最近访问</option>
        </select>
        {(tags.length > 0 || tag) && <select aria-label="筛选标签" value={tag} onChange={e => setTag(e.target.value)}>
          <option value="">全部标签</option>
          {tags.map(name => <option value={name} key={name}>{name}</option>)}
        </select>}
        {(search || tag || onlyStars) && <span className="muted" role="status">找到 {visible.length} 张</span>}
      </div>}

      {maps.length === 0 ? (
        <div className="empty">
          {busy ? <p role="status">正在读取导图…</p> : <>
            <p>从一个中心主题开始，逐步添加分支。</p>
            <button type="button" className="btn primary" onClick={onNew}>
              <Plus size={16} />新建第一张导图
            </button>
          </>}
        </div>
      ) : visible.length === 0 ? (
        <div className="empty">
          <p>没有匹配的导图。</p>
          <button className="btn" onClick={() => { setTag(''); setOnlyStars(false); setQuery(''); setOrder('最近修改') }}>清除筛选</button>
        </div>
      ) : (
        <ul className="map-grid">
          {visible.map(({ item, hit, tags }) => (
            <li key={item.id} className="map-card">
              <button
                type="button"
                className="map-card-main"
                onClick={() => onOpen(item.id, hit?.uid)}
              >
                <MapPreview root={item.mindMap.root} record={item} />
                <strong className="map-title">{item.title || '未命名导图'}</strong>
                {hit && <span className="map-match" title={hit.path}>定位到 · {hit.title}</span>}
                <span className="map-meta">{formatTime(item.updatedAt)}</span>
              </button>
              {!!tags.length && <div className="map-tags">{tags.slice(0, 3).map(name =>
                <button key={name} onClick={() => setTag(tag === name ? '' : name)}>{name}</button>)}</div>}
              <div className="map-card-footer">
                <button type="button" className="star-map" aria-pressed={stars.has(item.id)}
                  title={stars.has(item.id) ? '取消收藏' : '收藏到本机'} onClick={() => toggleStar(item.id)}>
                  <Star size={15} fill={stars.has(item.id) ? 'currentColor' : 'none'} />
                </button>
                {!configured ? <span className="badge">已存本机</span> : item.dirty || !item.sha ? (
                  <span className="badge warn">未同步</span>
                ) : (
                  <span className="badge ok">已同步</span>
                )}
                <div className="spacer" />
                <button
                  type="button"
                  className="btn ghost card-action"
                  title="重命名" aria-label="重命名"
                  disabled={busy}
                  onClick={() => setRenaming(item)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className="btn ghost danger-text card-action"
                  title="删除" aria-label="删除"
                  disabled={busy}
                  onClick={() => setPendingDelete(item)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <button className="linkish deleted-link" onClick={onDeleted}><Trash2 size={14} />最近删除</button>
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      {renaming && <RenameModal
        title="重命名导图"
        defaultName={renaming.title}
        busy={renameBusy}
        onClose={() => {
          if (!renameBusy) setRenaming(null)
        }}
        onSubmit={(title) => {
          setRenameBusy(true)
          void onRename(renaming, title)
            .finally(() => {
              setRenameBusy(false)
              setRenaming(null)
            })
        }}
      />}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="确认删除"
        danger
        busy={deleting}
        confirmLabel="删除"
        onCancel={() => {
          if (!deleting) setPendingDelete(null)
        }}
        onConfirm={() => {
          if (!pendingDelete) return
          setDeleting(true)
          void onDelete(pendingDelete).finally(() => {
            setDeleting(false)
            setPendingDelete(null)
          })
        }}
      >
        <p>
          确定删除「{pendingDelete?.title || '未命名导图'}」？
          {configured && pendingDelete?.sha ? '将同时删除本机和数据仓中的文件。' : '将删除这张本机草稿。'}
        </p>
      </ConfirmDialog>
    </div>
  )
}
