import { useState } from 'react'
import { Check, Search, Star } from 'lucide-react'
import { THEMES, curated, type ThemeOption } from '../mindmap/themes'
import { LAYOUTS, type LayoutValue } from '../mindmap/layouts'
import { usePreference } from '../preferences'
import { LayoutPreview } from './LayoutPreview'

type Props = {
  kind: '主题' | '结构'
  theme: string
  layout: string
  onTheme: (theme: string) => void
  onLayout: (layout: string) => void
}

const essentials = ['mindMap', 'logicalStructure', 'organizationStructure', 'timeline2', 'verticalTimeline', 'fishbone']
const groups = [
  { label: '层级与目录', items: LAYOUTS.filter(l => !/timeline|fishbone/i.test(l.value)) },
  { label: '时间轴', items: LAYOUTS.filter(l => /timeline/i.test(l.value)) },
  { label: '鱼骨图', items: LAYOUTS.filter(l => /fishbone/i.test(l.value)) },
]

export function StyleGallery({ kind, theme, layout, onTheme, onLayout }: Props) {
  const isTheme = kind === '主题'
  const current = isTheme ? theme : layout
  const [filter, setFilter] = useState('精选')
  const [query, setQuery] = useState('')
  const [favorites, saveFavorites] = usePreference<string[]>('styles.favorites.' + kind, [])
  const [recent, saveRecent] = usePreference<string[]>('styles.recent.' + kind, [])
  const choices: { value: string; label: string }[] = isTheme ? THEMES : [...LAYOUTS]
  const find = (key: string) => choices.find(option => option.value === key)
  const selected = find(current)
  const featured = isTheme ? curated.map(t => t.value) : essentials
  const sections = isTheme ? [
    { label: '精选配色', items: curated },
    { label: '浅色', items: THEMES.filter(t => !t.dark && !t.config) },
    { label: '深色', items: THEMES.filter(t => t.dark && !t.config) },
  ] : groups
  const term = query.trim().toLowerCase()
  const filtered = term ? choices.filter(item => (item.label + item.value).toLowerCase().includes(term))
    : (filter === '精选' ? featured : filter === '收藏' ? favorites : recent).map(find).filter(item => item !== undefined)

  function choose(value: string) {
    saveRecent([value, ...recent.filter(v => v !== value)].slice(0, 8))
    if (current !== value) (isTheme ? onTheme : onLayout)(value)
  }

  function tile({ value, label }: { value: string; label: string }) {
    const active = current === value
    const starred = favorites.includes(value)
    const palette: ThemeOption | undefined = isTheme ? THEMES.find(t => t.value === value) : undefined
    return <div className="style-tile" key={value}>
      <button className="style-choice" aria-pressed={active} title={label} onClick={() => choose(value)}>
        <LayoutPreview id={isTheme ? 'mindMap' : value as LayoutValue} theme={palette} />
        <span>{label}{active && <Check size={14} strokeWidth={2.5} />}</span>
      </button>
      <button className="style-star" aria-pressed={starred} title={(starred ? '取消收藏' : '收藏') + label}
        onClick={() => saveFavorites(starred ? favorites.filter(v => v !== value) : [value, ...favorites])}>
        <Star size={13} fill={starred ? 'currentColor' : 'none'} />
      </button>
    </div>
  }

  return <div className="style-gallery">
    <div className="switch-row">{['精选', '全部', '收藏', '最近'].map(name =>
      <button key={name} aria-pressed={name === filter} onClick={() => { setFilter(name); setQuery('') }}>{name}</button>)}</div>
    {filter === '全部' && <div className="gallery-search"><Search size={14} />
      <input type="search" aria-label={'搜索' + kind} placeholder={'搜索' + kind} value={query}
        onKeyDown={e => e.stopPropagation()} onChange={e => setQuery(e.target.value)} /></div>}
    {filter === '精选' && selected && !featured.includes(current) &&
      <button className="current-choice" onClick={() => { setFilter('全部'); setQuery(selected.label) }}>当前 · {selected.label}</button>}
    {filter === '全部' && !term ? sections.map(section => <section key={section.label}>
      <h3>{section.label}</h3><div className="style-grid">{section.items.map(tile)}</div>
    </section>) : filtered.length ? <div className="style-grid">{filtered.map(tile)}</div> :
      <p className="small-empty">{term ? '没有匹配项' : filter === '收藏' ? '点卡片上的星标即可收藏' : '最近使用的样式会显示在这里'}</p>}
  </div>
}
