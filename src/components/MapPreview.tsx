import { memo, useEffect, useState } from 'react'
import type { LocalMapRecord, MindMapNode } from '../types/map'
import { mapKey } from '../mindmap/reading'
import { readPreference } from '../preferences'

function caption(node: MindMapNode) {
  const text = node.data?.text || ''
  if (!node.data?.richText) return text.trim() || '空白节点'
  const template = document.createElement('template')
  template.innerHTML = text.replace(/<\/p>/gi, ' </p>')
  return template.content.textContent?.trim() || '空白节点'
}

export const MapPreview = memo(function MapPreview({ root, record }: { root: MindMapNode; record: LocalMapRecord }) {
  const key = mapKey(record)
  const [image, setImage] = useState('')
  useEffect(() => {
    const load = () => {
      const preview = readPreference<{ stamp?: string; image?: string }>('preview:' + key, {})
      setImage(preview.stamp === record.updatedAt ? preview.image || '' : '')
    }
    const refresh = (event: Event) => { if ((event as CustomEvent).detail === key) load() }
    load()
    window.addEventListener('map-preview', refresh)
    return () => window.removeEventListener('map-preview', refresh)
  }, [key, record.updatedAt])
  if (image) return <img className="saved-preview" alt="" src={image} />
  const children = root.children ?? []
  const name = caption(root)
  return <span className="card-preview">
    <span className="preview-root" title={name}>{name}</span>
    {!!children.length && <span className="preview-branches">
      {children.slice(0,3).map((child,i) => {
        const label = caption(child)
        return <span className="preview-branch" key={i}><span title={label}>{label}</span></span>
      })}
      {children.length > 3 && <span className="preview-branch preview-more">另有 {children.length - 3} 个分支</span>}
    </span>}
  </span>
})
