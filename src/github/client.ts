import {
  DEFAULT_BRANCH,
  DEFAULT_FOLDER,
  GithubApiError,
  parseRepo,
  type GithubContentItem,
  type GithubFileContent,
  type GithubSettings,
  type ParsedRepo,
} from './types'

/**
 * Prefer direct browser → api.github.com (GitHub supports CORS).
 * If that fails with a network/CORS error, fall back to the Vite proxy.
 */
let useProxy = false

function baseUrl(): string {
  return useProxy ? '/api/github' : 'https://api.github.com'
}

function requireRepo(settings: GithubSettings): ParsedRepo {
  const parsed = parseRepo(settings.repo)
  if (!parsed) {
    throw new GithubApiError(422, '仓库格式无效或未配置，请使用 owner/repo')
  }
  return parsed
}

function requireToken(settings: GithubSettings): string {
  const token = settings.token.trim()
  if (!token) {
    throw new GithubApiError(401, '未配置 GitHub PAT，请先在设置中填写')
  }
  return token
}

function toNetworkError(cause: unknown): GithubApiError {
  const detail =
    cause instanceof Error && cause.message ? cause.message : 'Failed to fetch'
  return new GithubApiError(0, detail)
}

async function githubFetch(
  settings: GithubSettings,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = requireToken(settings)
  const url = `${baseUrl()}${path}`
  const headers = new Headers(init.headers)
  // Only set headers GitHub lists in Access-Control-Allow-Headers.
  // Cache-Control is NOT allowed — browsers fail the CORS preflight.
  // Bust cache via fetch cache:'no-store' + query `_=`.
  if (!headers.has('Accept')) headers.set('Accept', 'application/vnd.github+json')
  headers.set('Authorization', `Bearer ${token}`)
  headers.set('X-GitHub-Api-Version', '2022-11-28')
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  let res: Response
  const read = !init.method || init.method === 'GET'
  try {
    res = await fetch(url, { ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(30_000) })
  } catch (networkErr) {
    if (networkErr instanceof DOMException && networkErr.name === 'TimeoutError') {
      throw new Error(read ? '读取 GitHub 超过 30 秒，请检查网络后刷新。' : 'GitHub 写入超过 30 秒，请刷新列表核对远端结果。')
    }
    // Vite /api/github proxy exists only in `vite dev`. Never flip permanently
    // on static hosts (GitHub Pages) — that path 404s and poisoned later calls.
    if (read && !useProxy && import.meta.env.DEV) {
      useProxy = true
      try {
        return await githubFetch(settings, path, init)
      } catch {
        useProxy = false
        throw toNetworkError(networkErr)
      }
    }
    throw toNetworkError(networkErr)
  }

  return res
}

async function parseError(res: Response): Promise<never> {
  let message = res.statusText || 'Unknown error'
  try {
    const body = (await res.json()) as { message?: string }
    if (body.message) message = body.message
  } catch {
    // ignore
  }
  if (res.status === 403) {
    const remaining = res.headers.get('X-RateLimit-Remaining')
    if (
      remaining === '0' ||
      /rate limit/i.test(message) ||
      /secondary rate/i.test(message)
    ) {
      throw new GithubApiError(403, 'API rate limit exceeded')
    }
  }
  throw new GithubApiError(res.status, message)
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary)
}

function decodeBase64ToUtf8(b64: string): string {
  const binary = atob(b64.replace(/\n/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}

function normalizeFolder(folder: string): string {
  return folder.replace(/^\/+|\/+$/g, '')
}

function encodeFilePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

export function mapPath(id: string): string {
  const folder = normalizeFolder(DEFAULT_FOLDER)
  const name = id.endsWith('.json') ? id : `${id}.json`
  return folder ? `${folder}/${name}` : name
}

export async function testConnection(
  settings: GithubSettings,
): Promise<string> {
  const { owner, name } = requireRepo(settings)
  requireToken(settings)
  const path = `/repos/${owner}/${name}`
  const res = await githubFetch(settings, path)
  if (!res.ok) await parseError(res)
  const data = (await res.json()) as { full_name: string; private: boolean }
  return `${data.full_name}${data.private ? '（私有）' : '（公开）'}`
}

export async function listMaps(
  settings: GithubSettings,
): Promise<{ items: GithubContentItem[]; complete: boolean }> {
  const { owner, name } = requireRepo(settings)
  requireToken(settings)
  const folder = normalizeFolder(DEFAULT_FOLDER)
  const bust = `_=${Date.now()}`
  const path = folder
    ? `/repos/${owner}/${name}/contents/${folder}?ref=${encodeURIComponent(DEFAULT_BRANCH)}&${bust}`
    : `/repos/${owner}/${name}/contents?ref=${encodeURIComponent(DEFAULT_BRANCH)}&${bust}`

  const res = await githubFetch(settings, path)
  if (res.status === 404 && folder) {
    // A repository's public metadata does not prove that its branch contents are readable.
    const treeRes = await githubFetch(settings, `/repos/${owner}/${name}/git/trees/${encodeURIComponent(DEFAULT_BRANCH)}?${bust}`)
    if (!treeRes.ok) await parseError(treeRes)
    const root: { truncated: boolean; tree: { path: string }[] } = await treeRes.json()
    const missing = root.truncated === false && Array.isArray(root.tree) &&
      root.tree.every(entry => typeof entry.path === 'string' && entry.path !== folder.split('/')[0])
    return { items: [], complete: missing }
  }
  if (!res.ok) await parseError(res)

  const data = (await res.json()) as GithubContentItem[] | GithubContentItem
  if (!Array.isArray(data)) {
    throw new GithubApiError(422, '路径不是目录')
  }

  const items = data
    .filter((item) => item.type === 'file' && item.name.endsWith('.json'))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  return { items, complete: data.length < 1000 }
}

export async function getFile(
  settings: GithubSettings,
  path: string,
  ref = DEFAULT_BRANCH,
): Promise<{ sha: string; text: string; path: string }> {
  const { owner, name } = requireRepo(settings)
  const bust = `_=${Date.now()}`
  const apiPath = `/repos/${owner}/${name}/contents/${encodeFilePath(path)}?ref=${encodeURIComponent(ref)}&${bust}`
  const res = await githubFetch(settings, apiPath, { headers: { Accept: 'application/vnd.github.object+json' } })
  if (!res.ok) await parseError(res)
  const data = (await res.json()) as GithubFileContent
  if (data.encoding === 'none' && data.sha) {
    // Large files omit inline content. Use the blob from this exact ref, including history reads.
    const blob = await githubFetch(settings, `/repos/${owner}/${name}/git/blobs/${encodeURIComponent(data.sha)}`, {
      headers: { Accept: 'application/vnd.github.raw+json' },
    })
    if (!blob.ok) await parseError(blob)
    return { path: data.path, sha: data.sha, text: await blob.text() }
  }
  if (data.encoding !== 'base64' || typeof data.content !== 'string') {
    throw new GithubApiError(422, '无法解码文件内容')
  }
  return {
    sha: data.sha,
    text: decodeBase64ToUtf8(data.content),
    path: data.path,
  }
}

export async function fileHistory(settings: GithubSettings, path: string) {
  const { owner, name } = requireRepo(settings)
  const params = new URLSearchParams({ path, sha: DEFAULT_BRANCH, per_page: '20' })
  const response = await githubFetch(settings, `/repos/${owner}/${name}/commits?${params}`)
  if (!response.ok) await parseError(response)
  const rows: { sha: string; commit: { message: string; author: { date: string } } }[] = await response.json()
  return rows.map(row => ({ sha: row.sha, date: row.commit.author.date, message: row.commit.message.split('\n')[0] }))
}

export async function putFile(
  settings: GithubSettings,
  path: string,
  contentText: string,
  message: string,
  sha?: string,
): Promise<{ sha: string; path: string }> {
  const { owner, name } = requireRepo(settings)
  const apiPath = `/repos/${owner}/${name}/contents/${encodeFilePath(path)}`
  const body: Record<string, string> = {
    message,
    content: encodeUtf8ToBase64(contentText),
    branch: DEFAULT_BRANCH,
  }
  if (sha) body.sha = sha

  const res = await githubFetch(settings, apiPath, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
  if (!res.ok) await parseError(res)
  const data = (await res.json()) as {
    content: { sha: string; path: string }
  }
  return { sha: data.content.sha, path: data.content.path }
}

export async function deleteFile(
  settings: GithubSettings,
  path: string,
  sha: string,
  message: string,
): Promise<void> {
  const trimmedSha = sha?.trim() ?? ''
  if (!trimmedSha) {
    throw new GithubApiError(
      422,
      "sha wasn't supplied — GitHub Contents delete requires the file blob sha; refresh the list and try again",
    )
  }
  const { owner, name } = requireRepo(settings)
  const apiPath = `/repos/${owner}/${name}/contents/${encodeFilePath(path)}`
  const res = await githubFetch(settings, apiPath, {
    method: 'DELETE',
    body: JSON.stringify({
      message,
      sha: trimmedSha,
      branch: DEFAULT_BRANCH,
    }),
  })
  if (!res.ok) await parseError(res)
}

export { useProxy }
