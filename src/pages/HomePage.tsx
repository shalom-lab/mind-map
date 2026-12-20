import { MapPreview } from '../components/MapPreview'
import { useDeferredValue, useMemo, useState } from 'react'
import { Star } from 'lucide-react'
import { catalogNodes } from '../mindmap/catalog'
import { readPreference } from '../preferences'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { RenameModal } from '../components/RenameModal'
import { isConfigured, repositoryKey } from '../github/storage'
import {
  DEFAULT_FOLDER,
  type GithubSettings,
} from '../github/types'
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
  onRename: (id: string, title: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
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
  const visible = order === '最近访问'
    ? matching.filter(row => recent.includes(row.item.id)).sort((a,b) => recent.indexOf(a.item.id) - recent.indexOf(b.item.id))
    : matching

  const unsynced = maps.filter((m) => m.dirty || !m.path).length

  return (
    <div className="page">
      <header className="page-header">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} />
          <div>
            <h1>思维导图</h1>
            <p className="sub">
              {configured
                ? `数据仓 ${settings.repo} · ${DEFAULT_FOLDER}/`
                : '本地草稿模式'}
            </p>
          </div>
        </div>
        <div className="header-actions">
          {configured && <a className="btn ghost" href={'https://github.com/' + settings.repo}
            target="_blank" rel="noreferrer" title="在 GitHub 打开数据仓">数据仓 ↗</a>}
          <button type="button" className="btn" onClick={onRefresh} disabled={busy}>
            {busy ? '同步中…' : '刷新'}
          </button>
          <button type="button" className="btn" onClick={onOpenSettings}>
            <span className="ui-emoji" aria-hidden="true">⚙️</span>设置
          </button>
          <button type="button" className="btn" onClick={onImport}>导入</button>
          <button type="button" className="btn" onClick={onTemplates}>模板</button>
          <button type="button" className="btn primary" onClick={onNew}>
            新建导图
          </button>
        </div>
      </header>

      {!configured && (
        <div className="banner warn callout">
          导图自动保存到本机。需要跨设备同步时，可连接 GitHub。
          <button type="button" className="linkish" onClick={onOpenSettings}>
            打开设置
          </button>
        </div>
      )}

      {configured && unsynced > 0 && (
        <div className="banner warn callout">
          有 {unsynced} 张导图尚未同步到远程。打开后点击「保存」即可推送到数据仓。
        </div>
      )}

      <div className="toolbar-row">
        <input
          className="search"
          placeholder="搜索标题、节点、备注和标签"
          aria-label="搜索导图"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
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
        <span className="muted">
          {visible.length} / {maps.length} 张
        </span>
      </div>

      {maps.length === 0 ? (
        <div className="empty">
          <p>{busy ? '正在读取远端导图…' : '还没有导图。'}</p>
          <button type="button" className="btn primary" onClick={onNew}>
            新建第一张
          </button>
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
                  className="btn ghost"
                  disabled={busy}
                  onClick={() => setRenaming(item)}
                >
                  重命名
                </button>
                <button
                  type="button"
                  className="btn ghost danger-text"
                  disabled={busy}
                  onClick={() => setPendingDelete(item)}
                >
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <button className="linkish deleted-link" onClick={onDeleted}>最近删除</button>
      <RenameModal
        open={Boolean(renaming)}
        title="重命名导图"
        defaultName={renaming?.title ?? ''}
        busy={renameBusy}
        onClose={() => {
          if (!renameBusy) setRenaming(null)
        }}
        onSubmit={(title) => {
          if (!renaming) return
          setRenameBusy(true)
          void onRename(renaming.id, title)
            .catch(() => {
              // parent shows toast
            })
            .finally(() => {
              setRenameBusy(false)
              setRenaming(null)
            })
        }}
      />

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
          void onDelete(pendingDelete.id).finally(() => {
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
