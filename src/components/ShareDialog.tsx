import { Check, Copy, Share2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export function ShareDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const link = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const url = new URL(import.meta.env.BASE_URL, location.origin).href
  useEffect(() => { dialog.current?.showModal() }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setMessage('已复制链接')
    } catch {
      link.current?.select()
      setMessage('请手动复制选中的链接')
    }
  }

  async function share() {
    try {
      await navigator.share({ title: '思维导图', url })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage('请复制链接分享')
    }
  }

  return <dialog ref={dialog} className="modal narrow import-dialog" aria-labelledby="share-title" onCancel={onClose}>
    <header className="modal-header">
      <h2 id="share-title">分享应用</h2>
      <button type="button" className="icon-btn" aria-label="关闭" onClick={onClose}><X size={18} /></button>
    </header>
    <label className="field">
      <span>首页链接，仅分享应用，不含个人导图</span>
      <input ref={link} value={url} readOnly onFocus={event => event.currentTarget.select()} />
    </label>
    <footer className="modal-footer">
      <span role="status" className="muted">{message}</span>
      <div className="spacer" />
      {typeof navigator.share === 'function' && <button className="btn" onClick={share}><Share2 size={15} />分享</button>}
      <button className="btn primary" onClick={copy}>
        {message === '已复制链接' ? <Check size={15} /> : <Copy size={15} />}复制链接
      </button>
    </footer>
  </dialog>
}
