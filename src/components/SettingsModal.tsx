import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { testConnection } from '../github/client'
import {
  clearSettings,
  isValidSettings,
  saveSettings,
} from '../github/storage'
import {
  DEFAULT_REPO_HINT,
  DEFAULT_SETTINGS,
  friendlyGithubError,
  parseRepo,
  type GithubSettings,
} from '../github/types'
import { ConfirmDialog } from './ConfirmDialog'
import { readPreference, writePreference } from '../preferences'

interface Props {
  initial: GithubSettings
  onClose: () => void
  onSaved: (settings: GithubSettings) => void
}

export function SettingsModal({ initial, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const [tokenInput, setTokenInput] = useState('')
  const [repoInput, setRepoInput] = useState(initial.repo)
  const [saved, setSaved] = useState<GithubSettings>(initial)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [automatic, setAutomatic] = useState(() => readPreference('auto-sync:' + initial.repo.toLowerCase(), false))

  const handleSave = async () => {
    const next: GithubSettings = {
      token: tokenInput.trim() || saved.token,
      repo: repoInput.trim(),
    }
    if (!next.token.trim()) {
      setErr('请填写 GitHub 访问令牌。')
      setMsg(null)
      return
    }
    if (!parseRepo(next.repo)) {
      setErr('仓库格式应为「用户名/仓库名」。')
      setMsg(null)
      return
    }
    if (!isValidSettings(next)) {
      setErr('请检查仓库名和访问令牌。')
      setMsg(null)
      return
    }

    setBusy(true)
    setMsg(null)
    setErr(null)
    try {
      const name = await testConnection(next)
      const ok = saveSettings(next)
      if (!ok) {
        setErr('保存失败：校验未通过或浏览器拒绝写入，原有设置未被覆盖')
        return
      }
      setSaved(next)
      const repo = next.repo.toLowerCase()
      writePreference('auto-sync:' + repo, automatic)
      window.dispatchEvent(new CustomEvent('map-auto-sync', { detail: { repo, enabled: automatic } }))
      setTokenInput('')
      onSaved(next)
      setMsg(`已保存并连接成功：${name}`)
    } catch (e) {
      setErr(friendlyGithubError(e))
    } finally {
      setBusy(false)
    }
  }

  const doClear = () => {
    setClearConfirmOpen(false)
    if (!clearSettings()) {
      setErr('无法清除设置，请检查浏览器的存储权限。')
      setMsg(null)
      return
    }
    const empty = { ...DEFAULT_SETTINGS }
    setSaved(empty)
    setTokenInput('')
    setRepoInput('')
    setAutomatic(false)
    onSaved(empty)
    setMsg('已清除本地设置')
    setErr(null)
  }

  return (
    <dialog ref={dialog} className="modal import-dialog settings-card" aria-labelledby="settings-title"
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => { if (busy) event.preventDefault(); else onClose() }}>
      <form onSubmit={e => { e.preventDefault(); if (!busy) void handleSave() }}>
        <header className="modal-header">
          <h2 id="settings-title">GitHub 同步</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭" disabled={busy}
          >
            <X size={18} />
          </button>
        </header>

        <label className="field">
          <span>数据仓库</span>
          <input autoFocus disabled={busy}
            placeholder={DEFAULT_REPO_HINT}
            spellCheck={false}
            value={repoInput}
            onChange={(e) => {
              const repo = e.target.value.trim()
              setRepoInput(repo)
              setAutomatic(readPreference('auto-sync:' + repo.toLowerCase(), false))
            }}
          />
        </label>

        <label className="field">
          <span>访问令牌</span>
          <input type="password" disabled={busy} autoComplete="off" spellCheck={false}
            placeholder={saved.token ? '已保存 · 输入新令牌可替换' : '输入 GitHub 个人访问令牌'}
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
          />
        </label>

        <label className="auto-choice"><input type="checkbox" disabled={busy} checked={automatic}
          onChange={event => setAutomatic(event.target.checked)} />停止编辑 3 秒后自动同步到此仓库</label>
        <details className="settings-help"><summary>令牌权限与存储</summary>
          <p>为数据仓库授予 Contents 读写权限。令牌仅保存在此浏览器，导图保存在仓库的 maps/ 目录。</p>
        </details>
        {msg && <div className="banner success" role="status">{msg}</div>}
        {err && <div className="banner error" role="alert">{err}</div>}

        <footer className="modal-footer">
          <button
            type="button"
            className="btn ghost danger-text"
            onClick={() => setClearConfirmOpen(true)}
            disabled={busy || (!saved.repo && !saved.token)}
          >
            清除配置
          </button>
          <div className="spacer" />
          <button
            type="submit"
            className="btn primary"
            disabled={busy}
          >
            {busy ? '保存中…' : '保存'}
          </button>
        </footer>
      </form>

      <ConfirmDialog
        open={clearConfirmOpen}
        title="确认清除"
        danger
        confirmLabel="清除"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={doClear}
      >
        <p>确定清除仓库和访问令牌？重新连接此仓库后，可再次查看它的本机草稿。</p>
      </ConfirmDialog>
    </dialog>
  )
}
