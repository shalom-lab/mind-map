import {
  DEFAULT_SETTINGS,
  looksLikeErrorPlaceholder,
  parseRepo,
  type GithubSettings,
} from './types'

/** Flat, hyphenated BYOK keys — mandatory convention. App slug: mindmap */
export const KEY_TOKEN = 'gh-mindmap-token'
export const KEY_REPO = 'gh-mindmap-repo'

/**
 * Silently read both keys from localStorage into settings shape.
 * Bootstrap is read-only — never setItem / removeItem here.
 */
export function loadSettings(): GithubSettings {
  try {
    return {
      token: localStorage.getItem(KEY_TOKEN) ?? '',
      repo: localStorage.getItem(KEY_REPO) ?? '',
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

/**
 * True only when token + repo are non-empty, repo parses as owner/name,
 * and neither looks like an error / placeholder string.
 */
export function isValidSettings(settings: GithubSettings): boolean {
  const token = settings.token.trim()
  const repo = settings.repo.trim()
  if (!token || looksLikeErrorPlaceholder(token)) return false
  if (!repo || looksLikeErrorPlaceholder(repo)) return false
  if (!parseRepo(repo)) return false
  return true
}

/**
 * Persist settings only after validation passes.
 * Empty / invalid / error-placeholder values are refused and do not
 * overwrite existing correct localStorage entries.
 * @returns true if both keys were written
 */
export function saveSettings(settings: GithubSettings): boolean {
  const token = settings.token.trim()
  const repo = settings.repo.trim()
  if (!isValidSettings({ token, repo })) {
    return false
  }
  return updateSettings(repo, token)
}

// Keep the flat keys paired if storage runs out of space on the second write.
function updateSettings(repo: string | null, token: string | null) {
  function write(key: string, value: string | null) {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  }
  try {
    const previousRepo = localStorage.getItem(KEY_REPO)
    write(KEY_REPO, repo)
    try {
      write(KEY_TOKEN, token)
    } catch {
      write(KEY_REPO, previousRepo)
      return false
    }
    return true
  } catch {
    return false
  }
}

export function clearSettings() {
  return updateSettings(null, null)
}

export function isConfigured(settings: GithubSettings): boolean {
  return isValidSettings(settings)
}

export function repositoryKey(settings: GithubSettings): string {
  return isConfigured(settings) ? settings.repo.trim().toLowerCase() : ''
}
