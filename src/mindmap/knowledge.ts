import type { LocalMapRecord, MindMapNode } from '../types/map'
import { titleFromNode } from '../types/map'
import { tagNames } from './catalog'

export type Topic = {
  map: string
  mapName: string
  uid: string
  parentUid?: string
  title: string
  path: string[]
  note: string
  url: string
  tags: string[]
  links: string[]
  children: string[]
}

export function topicsIn(root: MindMapNode, map: string, mapName: string) {
  const topics: Topic[] = []
  function visit(node: MindMapNode, path: string[], parentUid?: string) {
    const { uid, note, hyperlink, tag, associativeLineTargets } = node.data
    const title = titleFromNode(node) || '空白节点'
    const children = node.children ?? []
    topics.push({
      map, mapName, uid: String(uid ?? ''), parentUid, title, path, note: String(note ?? ''), url: String(hyperlink ?? ''),
      tags: tagNames(tag),
      links: Array.isArray(associativeLineTargets) ? associativeLineTargets.map(String) : [],
      children: children.map(titleFromNode),
    })
    for (const child of children) visit(child, [...path, title], String(uid ?? ''))
  }
  visit(root, [])
  return topics
}

export function otherTopics(maps: LocalMapRecord[], mapId: string) {
  return maps.filter(map => map.id !== mapId).flatMap(map => topicsIn(map.mindMap.root, map.id, map.title))
}

export function references(topic: Topic) {
  return Array.from(topic.note.matchAll(/\[\[([^\]\n]+)\]\]/g), match => match[1].trim())
}

export function pointsTo(from: Topic, to: Topic) {
  if (from === to) return false
  if (from.map === to.map && from.links.includes(to.uid)) return true
  if (references(from).some(name => name === to.title || name === to.mapName + '/' + to.title)) return true
  if (!from.url.includes('#map=')) return false
  const params = new URLSearchParams(from.url.split('#')[1])
  return params.get('map') === to.map && (params.has('node') ? params.get('node') === to.uid : !to.path.length)
}

export function topicUrl(topic: Topic) {
  const params = new URLSearchParams({ map: topic.map })
  if (topic.uid) params.set('node', topic.uid)
  return location.origin + location.pathname + '#' + params
}
