import { useState } from 'react'

export function readPreference<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem('mind-map.' + key)
    return raw === null ? fallback : JSON.parse(raw) ?? fallback
  } catch { return fallback }
}

export function writePreference(key: string, value: unknown) {
  try { localStorage.setItem('mind-map.' + key, JSON.stringify(value)) }
  catch { /* Private browsing may only allow in-session preferences. */ }
}

export function usePreference<T>(key: string, initial: T) {
  const [value, setValue] = useState(() => readPreference(key, initial))
  function update(next: T) {
    setValue(next)
    writePreference(key, next)
  }
  return [value, update] as const
}
