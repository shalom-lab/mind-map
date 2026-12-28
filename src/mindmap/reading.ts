import type { MindMapInstance, RenderNode } from 'simple-mind-map'
import type { LocalMapRecord, MindMapFullData, MindMapNode } from '../types/map'
import { readPreference, writePreference } from '../preferences'

export function mapKey(record: LocalMapRecord) {
  return record.repo + ':' + record.id
}

export function bindReadingEmphasis(api: MindMapInstance) {
  let nodes: { element: SVGElement; branch: RenderNode; depth: number }[] = []
  let active: RenderNode | null = null
  let far = api.view.scale < 0.6
  let timer = 0
  function paint() {
    for (const { element, branch, depth } of nodes) {
      element.classList.toggle('read-muted', !!active && branch !== active)
      element.classList.toggle('read-secondary', !active && far && depth > 1)
    }
  }
  function clear() {
    window.clearTimeout(timer)
    for (const { element } of nodes) element.classList.remove('read-secondary', 'read-muted')
    nodes = []
    active = null
  }
  function refresh() {
    clear()
    function collect(node: RenderNode, branch: RenderNode) {
      if (node.group) nodes.push({ element: node.group.node, branch, depth: node.layerIndex })
      for (const child of node.children) collect(child, branch)
    }
    for (const child of api.renderer.root?.children ?? []) collect(child, child)
    paint()
  }
  function enter(target: unknown) {
    if (!window.matchMedia('(hover:hover)').matches) return
    let branch = target as RenderNode
    while (branch.parent && !branch.parent.isRoot) branch = branch.parent
    window.clearTimeout(timer)
    if (active === branch) return
    timer = window.setTimeout(() => {
      active = branch.isRoot ? null : branch
      paint()
    }, 130)
  }
  function leave() {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => { active = null; paint() }, 120)
  }
  function zoom(value: unknown) {
    const next = Number(value) < 0.6
    if (far !== next) { far = next; paint() }
  }
  refresh()
  api.on('node_tree_render_end', refresh)
  api.on('node_mouseenter', enter)
  api.on('node_mouseleave', leave)
  api.on('scale', zoom)
  return () => {
    clear()
    api.off('node_tree_render_end', refresh)
    api.off('node_mouseenter', enter)
    api.off('node_mouseleave', leave)
    api.off('scale', zoom)
  }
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

export type CanvasScene = MindMapFullData & { restoredPosition?: boolean }

// Some imports contain an empty view object. The renderer needs both halves of the transform.
function usableView(view: MindMapFullData['view']) {
  const state = view?.state as { scale?: number; x?: number; y?: number } | undefined
  return state && Number.isFinite(state.scale) && Number(state.scale) > 0 &&
    Number.isFinite(state.x) && Number.isFinite(state.y) &&
    view?.transform && typeof view.transform === 'object' ? view : null
}

export function initialScene(record: LocalMapRecord): CanvasScene {
  const data = structuredClone(record.mindMap)
  data.view = usableView(data.view)
  const saved = readPreference<Position | null>('position:' + mapKey(record), null)
  const restore = saved && saved.layout === data.layout && Array.isArray(saved.collapsed)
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
  const position = restore && usableView(saved.view)
  if (position) return { ...data, view: position, restoredPosition: true }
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
