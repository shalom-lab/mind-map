import { memo } from 'react'
import type { MindMapNode } from '../types/map'

function caption(node: MindMapNode) {
  const text = node.data?.text || ''
  if (!node.data?.richText) return text.trim() || '空白节点'
  const template = document.createElement('template')
  template.innerHTML = text.replace(/<\/p>/gi, ' </p>')
  return template.content.textContent?.trim() || '空白节点'
}

export const MapPreview = memo(function MapPreview({ root }: { root: MindMapNode }) {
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
