import {
  idFromPath,
  normalizeFullData,
  titleFromNode,
  type LocalMapRecord,
  type MapDocument,
  type MindMapFullData,
} from '../types/map'

import { loadSettings, repositoryKey } from '../github/storage'
import { validateTree } from '../mindmap/validateTree'

const IDB_NAME = 'mindmap-byok'
const IDB_VERSION = 2
const IDB_STORE = 'repositoryMaps'

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION)
    req.onblocked = () => reject(new Error('请关闭其他旧版导图页面后刷新。'))
    req.onerror = () => reject(req.error)
    req.onupgradeneeded = () => {
      const db = req.result
      const store = db.createObjectStore(IDB_STORE, { keyPath: ['repo', 'id'] })
      store.createIndex('repo', 'repo')
      if (!db.objectStoreNames.contains('maps')) return

      // Legacy rows have no repository identity. Never replay an unscoped deletion.
      const repo = repositoryKey(loadSettings())
      const cursor = req.transaction!.objectStore('maps').openCursor()
      cursor.onsuccess = () => {
        const row = cursor.result
        if (!row) return
        const old = row.value
        if (old?.version === 1 && old.id && old.mindMap && !old.deleted) {
          const binding = repo && old.sha ? {} : { path: null, sha: null, dirty: true }
          store.add({ ...old, ...binding, repo, revision: crypto.randomUUID() })
        }
        row.continue()
      }
    }
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close()
      resolve(req.result)
    }
  })
}

// A successful request may still be rolled back, for example on a quota error.
async function transaction<T>(mode: IDBTransactionMode, start: (store: IDBObjectStore) => () => T) {
  const db = await openIdb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode)
      tx.onabort = () => reject(tx.error ?? new Error('导图已在其他页面更新，请先导出当前内容再重新打开。'))
      const result = start(tx.objectStore(IDB_STORE))
      tx.oncomplete = () => resolve(result())
    })
  } finally {
    db.close()
  }
}

export async function loadAllLocal(repo: string): Promise<LocalMapRecord[]> {
  const rows = await transaction('readonly', store => {
    const request = store.index('repo').getAll(repo)
    return () => request.result as LocalMapRecord[]
  })
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function loadLocal(repo: string, id: string): Promise<LocalMapRecord | undefined> {
  return transaction('readonly', store => {
    const request = store.get([repo, id])
    return () => request.result
  })
}

// Compare the revision inside the same transaction as the write and any conflict copy.
export function replaceLocal(previous: LocalMapRecord | undefined, next: LocalMapRecord, copy?: LocalMapRecord) {
  const record = { ...next, revision: crypto.randomUUID() }
  return transaction('readwrite', store => {
    const request = store.get([record.repo, record.id])
    request.onsuccess = () => {
      if (request.result?.revision !== previous?.revision) {
        store.transaction.abort()
        return
      }
      if (copy) store.add(copy)
      store.put(record)
    }
    return () => record
  })
}

export function removeLocal(record: LocalMapRecord) {
  return transaction('readwrite', store => {
    const key = [record.repo, record.id]
    const request = store.get(key)
    request.onsuccess = () => {
      if (request.result?.revision === record.revision) store.delete(key)
      else if (request.result) store.transaction.abort()
    }
    return () => undefined
  })
}

// Only unbound local drafts can follow a first-time connection.
export function attachLocalDrafts(repo: string) {
  return transaction('readwrite', store => {
    const request = store.index('repo').openCursor('')
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      const draft: LocalMapRecord = cursor.value
      const lookup = store.get([repo, draft.id])
      lookup.onsuccess = () => {
        const id = lookup.result ? crypto.randomUUID() : draft.id
        store.add({ ...draft, repo, id, revision: crypto.randomUUID(), sha: null, path: null, dirty: true })
        cursor.delete()
        cursor.continue()
      }
    }
    return () => undefined
  })
}

export function parseMapDocument(
  text: string,
  fallback?: { path?: string; name?: string },
): MapDocument {
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('无法解析 JSON：文件内容不是合法 JSON')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('文件不是有效的思维导图 JSON')
  }
  const obj = parsed as Partial<MapDocument> & {
    root?: unknown
    data?: unknown
  }

  if (obj.version === 1 && obj.mindMap) {
    validateTree(obj.mindMap.root ?? obj.mindMap)
    const mindMap = normalizeFullData(obj.mindMap)
    const id =
      (typeof obj.id === 'string' && obj.id) ||
      idFromPath(fallback?.path) ||
      crypto.randomUUID()
    const title =
      (typeof obj.title === 'string' && obj.title.trim()) ||
      titleFromNode(mindMap.root) ||
      fallback?.name?.replace(/\.json$/i, '') ||
      '未命名导图'
    return {
      version: 1,
      id,
      title,
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt
          ? obj.updatedAt
          : new Date().toISOString(),
      mindMap,
    }
  }

  // Accept raw simple-mind-map full data or a bare node tree / .smm export.
  const hasRoot = Boolean(obj.root)
  const hasNode = Boolean((obj as { data?: unknown }).data)
  if (!hasRoot && !hasNode) {
    throw new Error('文件不是有效的思维导图（缺少 mindMap / root / data）')
  }
  validateTree(obj.root ?? obj)
  const mindMap: MindMapFullData = hasRoot
    ? normalizeFullData(obj)
    : normalizeFullData({ root: obj })
  return {
    version: 1,
    id: idFromPath(fallback?.path) || crypto.randomUUID(),
    title:
      titleFromNode(mindMap.root) ||
      fallback?.name?.replace(/\.json$/i, '') ||
      '未命名导图',
    updatedAt: new Date().toISOString(),
    mindMap,
  }
}

export function serializeDocument(doc: MapDocument): string {
  const payload: MapDocument = {
    version: 1,
    id: doc.id,
    title: doc.title,
    updatedAt: doc.updatedAt,
    mindMap: doc.mindMap,
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

export function toDocument(record: LocalMapRecord): MapDocument {
  return {
    version: 1,
    id: record.id,
    title: record.title,
    updatedAt: record.updatedAt,
    mindMap: record.mindMap,
  }
}
