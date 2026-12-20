import type { MindMapNode } from '../types/map'

export function tagNames(tags: unknown): string[] {
  if (!Array.isArray(tags)) return []
  return tags.map(t => typeof t === 'string' ? t : t?.text)
    .filter((name): name is string => typeof name === 'string' && !!name.trim())
}

export function catalogNodes(root: MindMapNode) {
  const entries: { uid?: string; title: string; path: string; tags: string[]; search: string }[] = []
  function visit(node: MindMapNode, path = '') {
    const { text, richText, tag, uid, note } = node.data
    const title = richText ? String(text).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&') : text
    const tags = tagNames(tag)
    entries.push({
      uid: typeof uid === 'string' ? uid : undefined,
      title, path, tags, search: [title, note, ...tags].join('\n').toLowerCase(),
    })
    if (Array.isArray(node.children) && node.children.length) {
      const next = path ? path + ' › ' + title : title
      node.children.forEach(child => visit(child, next))
    }
  }
  visit(root)
  return entries
}
