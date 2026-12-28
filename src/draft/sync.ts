import { deleteFile, getFile, listMaps, mapPath, putFile } from '../github/client'
import { repositoryKey } from '../github/storage'
import { friendlyGithubError, type GithubSettings } from '../github/types'
import { contentKey, createDocument, type LocalMapRecord, type MapDocument, type MindMapFullData, type MindMapNode } from '../types/map'
import { loadAllLocal, parseMapDocument, removeLocal, replaceLocal, serializeDocument } from './storage'

export async function listVisibleMaps(repo: string) {
  const all = await loadAllLocal(repo)
  return all.filter(record => !record.deleted)
}

function draft(repo: string, doc: MapDocument): LocalMapRecord {
  return { ...doc, repo, revision: crypto.randomUUID(), path: null, sha: null, dirty: true, deleted: false }
}

export function createLocalMap(repo: string, title = '未命名导图', data?: MindMapFullData) {
  const doc = createDocument(title)
  if (data) doc.mindMap = data
  else doc.mindMap.theme = { template: 'studio-iris', config: {} }
  // Search and bookmarks need stable IDs even if the map is closed without an edit.
  function assignIds(node: MindMapNode) {
    if (!node.data.uid) node.data.uid = crypto.randomUUID()
    node.children?.forEach(assignIds)
  }
  assignIds(doc.mindMap.root)
  return replaceLocal(undefined, draft(repo, doc))
}

export function saveMapLocal(prev: LocalMapRecord, doc: MapDocument, dirty: boolean) {
  return replaceLocal(prev, { ...prev, ...doc, dirty })
}

function checkRepository(record: LocalMapRecord, settings: GithubSettings) {
  if (record.repo !== repositoryKey(settings)) throw new Error('数据仓已切换，请重新打开导图。')
}

export async function uploadMap(local: LocalMapRecord, settings: GithubSettings) {
  checkRepository(local, settings)
  if (!local.repo || !local.dirty) return null
  return putFile(
    settings, local.path || mapPath(local.id), serializeDocument(local),
    local.sha ? `Update mind map: ${local.title}` : `Add mind map: ${local.title}`,
    local.sha ?? undefined,
  )
}

export async function deleteMap(prev: LocalMapRecord, settings: GithubSettings) {
  checkRepository(prev, settings)
  if (!prev.path || !prev.sha || !prev.repo) {
    await removeLocal(prev)
    return '已删除本机导图'
  }
  // Claim the confirmed revision before contacting GitHub. Keep it readable until
  // the request succeeds so an interrupted or rejected delete cannot hide the draft.
  const confirmed = await replaceLocal(prev, prev)
  await deleteFile(settings, prev.path, prev.sha, `Delete mind map: ${prev.title}`)
  await removeLocal(confirmed)
  return '已删除本机与远程文件'
}

export async function refreshMaps(settings: GithubSettings, isOpen: (id: string) => boolean) {
  const repo = repositoryKey(settings)
  const warnings: string[] = []
  if (!repo) return warnings
  const local = await loadAllLocal(repo)
  const { items: remote, complete } = await listMaps(settings)
  const byPath = new Map(local.filter(m => m.path).map(m => [m.path, m]))
  const byId = new Map(local.map(m => [m.id, m]))
  const remotePaths = new Set(remote.map(item => item.path))

  async function pull(item: typeof remote[number]) {
    const existing = byPath.get(item.path) ?? byId.get(item.name.slice(0, -5))
    if (existing && isOpen(existing.id)) return
    if (existing && !existing.deleted && !existing.dirty && existing.sha === item.sha) return
    const file = await getFile(settings, item.path)
    const doc = parseMapDocument(file.text, file)
    const prev = existing ?? byId.get(doc.id)
    if (isOpen(doc.id)) return
    if (prev && (prev.id !== doc.id || (prev.path && prev.path !== file.path))) {
      throw new Error('文件路径或导图标识冲突，已保留本机版本。')
    }
    const next = { ...draft(repo, doc), dirty: false, path: file.path, sha: file.sha }
    if (prev?.dirty && contentKey(prev) !== contentKey(doc)) {
      if (prev.sha === file.sha) return
      const copy = draft(repo, { ...prev, id: crypto.randomUUID(), title: prev.title + '（本机副本）' })
      await replaceLocal(prev, next, copy)
      warnings.push(`「${prev.title}」两端都有修改，已保留远端版本和本机副本。`)
      return
    }
    await replaceLocal(prev, next)
  }

  const queue = remote.values()
  async function worker() {
    for (const item of queue) {
      try {
        await pull(item)
      } catch (error) {
        warnings.push(`${item.name}：${friendlyGithubError(error)}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(remote.length, 4) }, worker))

  // Never infer a deletion from a partial or failed listing.
  if (!complete && (remote.length || local.some(m => m.sha))) warnings.push('远端目录不完整，已保留本机缓存。')
  if (warnings.length || !complete) return warnings
  for (const rec of local) {
    if (!rec.path || remotePaths.has(rec.path) || isOpen(rec.id)) continue
    if (rec.dirty && !rec.deleted) {
      await replaceLocal(rec, { ...rec, path: null, sha: null })
      warnings.push(`「${rec.title}」远端文件已移除，本机修改已保留。`)
    } else {
      await removeLocal(rec)
    }
  }
  return warnings
}

export async function renameMap(prev: LocalMapRecord, title: string, settings: GithubSettings) {
  checkRepository(prev, settings)
  const next = { ...prev, title: title.trim() || '未命名导图', updatedAt: new Date().toISOString(), dirty: true }
  const local = await replaceLocal(prev, next)
  const result = await uploadMap(local, settings)
  return result ? replaceLocal(local, { ...local, ...result, dirty: false }) : local
}
