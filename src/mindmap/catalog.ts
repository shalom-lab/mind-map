import type { MindMapNode } from '../types/map'

export function catalogNodes(root: MindMapNode) {
  const entries: { uid?: string; title: string; tags: string[]; search: string }[] = []
  function visit(node: MindMapNode) {
    const { text, richText, tag, uid, note } = node.data
    const title = richText ? String(text).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&') : text
    const tags = Array.isArray(tag) ? tag.map(t => typeof t === 'string' ? t : t?.text)
      .filter((name): name is string => typeof name === 'string' && !!name.trim()) : []
    entries.push({
      uid: typeof uid === 'string' ? uid : undefined,
      title, tags, search: [title, note, ...tags].join('\n').toLowerCase(),
    })
    if (Array.isArray(node.children)) node.children.forEach(visit)
  }
  visit(root)
  return entries
}
