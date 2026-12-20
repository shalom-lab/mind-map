import type { MindMapInstance } from 'simple-mind-map'
import type { LocalMapRecord, MindMapFullData, MindMapNode } from '../types/map'
import { readPreference, writePreference } from '../preferences'

export function mapKey(record: LocalMapRecord) {
  return record.repo + ':' + record.id
}

export function findPath(node: MindMapNode, uid: string): MindMapNode[] {
  if (node.data.uid === uid) return [node]
  for (const child of node.children ?? []) {
    const path = findPath(child, uid)
    if (path.length) return [node, ...path]
  }
  return []
}

export function mergeBranch(full: MindMapFullData, uid: string, branch: MindMapFullData) {
  const root = structuredClone(full.root)
  const target = findPath(root, uid).at(-1)
  if (!target || branch.root.data.uid !== uid) throw new Error('找不到原分支，请先导出备份。')
  target.data = { ...branch.root.data, uid }
  target.children = branch.root.children
  return { ...full, root }
}

type Position = { view: MindMapFullData['view']; collapsed: string[]; layout?: string }

export function initialScene(record: LocalMapRecord) {
  const data = structuredClone(record.mindMap)
  const saved = readPreference<Position | null>('position:' + mapKey(record), null)
  const restore = saved && saved.layout === data.layout
  const collapsed = new Set(restore ? saved.collapsed : [])
  let count = 0
  function visit(node: MindMapNode, depth: number, apply: boolean) {
    if (apply && depth && node.children?.length) {
      node.data.expand = restore ? !collapsed.has(String(node.data.uid)) : depth < 2
    }
    if (!apply) count++
    node.children?.forEach(child => visit(child, depth + 1, apply))
  }
  visit(data.root, 0, false)
  if (restore || (count > 100 && !data.view)) visit(data.root, 0, true)
  if (restore) data.view = saved.view
  return data
}

export function rememberPosition(api: MindMapInstance, key: string) {
  const collapsed: string[] = []
  function visit(node: MindMapNode) {
    if (node.data.expand === false && node.data.uid) collapsed.push(String(node.data.uid))
    node.children?.forEach(visit)
  }
  if (api.renderer.renderTree) visit(api.renderer.renderTree)
  writePreference('position:' + key, { collapsed, layout: api.getLayout(), view: api.view.getTransformData() })
}

export function rememberPreview(api: MindMapInstance, key: string, stamp: string) {
  if (readPreference<{ stamp?: string }>('preview:' + key, {}).stamp === stamp) return
  try {
    const { svgHTML } = api.getSvgData({ paddingX: 18, paddingY: 16 })
    const background = String(api.getThemeConfig().backgroundColor || '#fff')
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 220
      const context = canvas.getContext('2d')
      if (!context) return
      context.fillStyle = background
      context.fillRect(0, 0, canvas.width, canvas.height)
      const ratio = Math.min(canvas.width / image.width, canvas.height / image.height)
      const w = image.width * ratio
      const h = image.height * ratio
      context.drawImage(image, (480-w)/2, (220-h)/2, w, h)
      try {
        writePreference('preview:' + key, { stamp, image: canvas.toDataURL('image/webp', .87) })
        window.dispatchEvent(new CustomEvent('map-preview', { detail: key }))
      } catch { /* The text overview remains available for restricted images. */ }
    }
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgHTML)
  } catch { /* A preview is optional when the canvas is not fully rendered. */ }
}
