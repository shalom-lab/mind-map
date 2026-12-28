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
const IDB_VERSION = 4
const IDB_STORE = 'repositoryMaps'
const HISTORY = 'versions'

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION)
    req.onblocked = () => reject(new Error('请关闭其他旧版导图页面后刷新。'))
    req.onerror = () => reject(req.error)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(HISTORY)) {
        const versions = db.createObjectStore(HISTORY, { keyPath: ['repo', 'id', 'revision'] })
        versions.createIndex('document', ['repo', 'id', 'savedAt'])
        versions.createIndex('repository', ['repo', 'savedAt'])
      }
      if (db.objectStoreNames.contains(IDB_STORE)) {
        // A tab could close between marking a row deleted and receiving GitHub's reply.
        // Make the local copy available. Normal refresh reconciles it without issuing a DELETE.
        const pending = req.transaction!.objectStore(IDB_STORE).openCursor()
        pending.onsuccess = () => {
          const row = pending.result
          if (!row) return
          if (row.value.deleted) {
            row.update({ ...row.value, deleted: false, revision: crypto.randomUUID() })
          }
          row.continue()
        }
        return
      }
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
      const tx = db.transaction([IDB_STORE, HISTORY], mode)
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

export type Version = MapDocument & { repo: string; revision: string; savedAt: number; removed: boolean }

function archive(store: IDBObjectStore, record: LocalMapRecord, removed = false) {
  const versions = store.transaction.objectStore(HISTORY)
  const { repo, id, revision } = record
  versions.put({ ...toDocument(record), repo, revision, savedAt: Date.now(), removed })
  const range = IDBKeyRange.bound([repo, id, 0], [repo, id, Infinity])
  const keys = versions.index('document').getAllKeys(range)
  keys.onsuccess = () => {
    for (const key of keys.result.slice(0, -20)) versions.delete(key)
  }
}

export function loadVersions(repo: string, id?: string) {
  return transaction('readonly', store => {
    const index = store.transaction.objectStore(HISTORY).index(id ? 'document' : 'repository')
    const prefix = id ? [repo, id] : [repo]
    const cursor = index.openCursor(IDBKeyRange.bound([...prefix, 0], [...prefix, Infinity]), 'prev')
    const versions: Version[] = []
    cursor.onsuccess = () => {
      const row = cursor.result
      if (!row || versions.length >= 20) return
      if (id || row.value.removed) versions.push(row.value)
      row.continue()
    }
    return () => versions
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
      if (previous && !previous.deleted && !next.deleted && previous.updatedAt !== next.updatedAt) {
        archive(store, previous)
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
      if (request.result?.revision === record.revision) {
        archive(store, record, true)
        store.delete(key)
      }
      else if (request.result) store.transaction.abort()
    }
    return () => undefined
  })
}

// Only unbound local drafts can follow a first-time connection.
export function attachLocalDrafts(repo: string) {
  return transaction('readwrite', store => {
    const versions = store.transaction.objectStore(HISTORY)
    const history = versions.index('document')
    const request = store.index('repo').openCursor('')
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      const draft: LocalMapRecord = cursor.value
      const lookup = store.getKey([repo, draft.id])
      const collision = history.getKey(IDBKeyRange.bound([repo, draft.id, 0], [repo, draft.id, Infinity]))
      const oldVersions = history.getAll(IDBKeyRange.bound(['', draft.id, 0], ['', draft.id, Infinity]))
      oldVersions.onsuccess = () => {
        // Requests in this transaction complete in order. Keep unrelated history separate,
        // even when the destination document has since been deleted.
        const id = lookup.result || collision.result ? crypto.randomUUID() : draft.id
        store.add({ ...draft, repo, id, revision: crypto.randomUUID(), sha: null, path: null, dirty: true })
        for (const version of oldVersions.result as Version[]) {
          versions.add({ ...version, repo, id })
          versions.delete(['', draft.id, version.revision])
        }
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
