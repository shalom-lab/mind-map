export interface GithubSettings {
  /** PAT from localStorage key gh-mindmap-token */
  token: string
  /** owner/name from localStorage key gh-mindmap-repo */
  repo: string
}

export const DEFAULT_SETTINGS: GithubSettings = {
  token: '',
  repo: '',
}

/** Hardcoded defaults for Contents API (not BYOK keys). */
export const DEFAULT_BRANCH = 'main'
export const DEFAULT_FOLDER = 'maps'
export const DEFAULT_REPO_HINT = 'shalom-lab/mind-map-data'

export interface ParsedRepo {
  owner: string
  name: string
}

/** Split `owner/name` only when calling GitHub API. */
export function parseRepo(repo: string): ParsedRepo | null {
  const trimmed = repo.trim()
  const slash = trimmed.indexOf('/')
  if (slash <= 0 || slash === trimmed.length - 1) return null
  const owner = trimmed.slice(0, slash)
  const name = trimmed.slice(slash + 1)
  if (!/^[\w-]+$/.test(owner) || !/^[\w.-]+$/.test(name) || name === '.' || name === '..') return null
  if (looksLikeErrorPlaceholder(owner) || looksLikeErrorPlaceholder(name)) {
    return null
  }
  return { owner, name }
}

/** Values that must never be persisted as token/repo (errors, empties, test junk). */
export function looksLikeErrorPlaceholder(value: string): boolean {
  const v = value.trim()
  if (!v) return true
  if (/^(undefined|null|nan|true|false)$/i.test(v)) return true
  if (/failed to fetch/i.test(v)) return true
  if (/^(error|failed|failure|n\/a|none|test|testing)$/i.test(v)) return true
  if (/api\s*rate\s*limit/i.test(v)) return true
  if (/权限不足|认证失败|未找到|网络请求失败|未配置/.test(v)) return true
  return false
}

export interface GithubContentItem {
  name: string
  path: string
  sha: string
  size: number
  type: 'file' | 'dir' | string
  download_url: string | null
}

export interface GithubFileContent {
  name: string
  path: string
  sha: string
  size: number
  content: string
  encoding: string
}

export class GithubApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'GithubApiError'
    this.status = status
  }
}

function isNetworkFetchError(err: unknown): boolean {
  if (err instanceof TypeError) return true
  if (!(err instanceof Error)) return false
  return /failed to fetch|networkerror|load failed|network request failed/i.test(
    err.message,
  )
}

const NETWORK_FAIL_HINT = '无法连接 GitHub，请检查网络后重试。'

export function friendlyGithubError(err: unknown): string {
  if (err instanceof GithubApiError) {
    const msg = err.message || ''
    const shaIssue =
      /sha/i.test(msg) ||
      /wasn't supplied/i.test(msg) ||
      /does not match/i.test(msg)
    if (err.status === 0) {
      return NETWORK_FAIL_HINT
    }
    switch (err.status) {
      case 401:
        return '访问令牌无效或已过期，请在设置中更新。'
      case 429:
        return 'GitHub 请求过于频繁，请稍后再试。'
      case 403:
        if (
          /rate limit/i.test(msg) ||
          /secondary rate/i.test(msg) ||
          /API rate limit exceeded/i.test(msg)
        ) {
          return 'GitHub 请求过于频繁，请稍后再试。'
        }
        return '访问权限不足，请确认令牌已获得此仓库的内容读写权限。'
      case 404:
        return '无法访问文件，请检查仓库名称、main 分支和访问权限。'
      case 409:
        return '远端文件有变化，请回到首页刷新列表，核对版本后重试。'
      case 422:
        return shaIssue
          ? '文件版本已变化，请刷新列表后重试。'
          : 'GitHub 无法处理此文件，请检查文件格式和仓库设置。'
      default:
        return 'GitHub 暂时无法完成操作，请稍后重试。'
    }
  }
  if (isNetworkFetchError(err)) {
    return NETWORK_FAIL_HINT
  }
  if (err instanceof Error) return err.message
  return String(err)
}

/** Mask token for status display — never show full secret. */
export function maskToken(token: string): string {
  const t = token.trim()
  if (!t) return ''
  if (t.length <= 4) return '••••'
  return `••••${t.slice(-4)}`
}
