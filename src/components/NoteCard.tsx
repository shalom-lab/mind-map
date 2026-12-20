import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { StickyNote, X } from 'lucide-react'
import type { RenderNode } from 'simple-mind-map'
import { NoteMarkdown } from './NoteMarkdown'

export type NotePreview = {
  node: RenderNode
  text: string
  left: number
  bottom: number
  pinned: boolean
}

type Props = {
  note: NotePreview
  canvas: HTMLElement
  scale: number
  onEnter: () => void
  onLeave: () => void
  onClose: () => void
}

// Rich-text node titles are displayed on a single line.
function plainText(text: string) {
  const template = document.createElement('template')
  template.innerHTML = text.replace(/<br\s*\/?>|<\/(?:p|li|div)>/gi, '\n')
  return template.content.textContent?.trim()
}

export function NoteCard({ note, canvas, scale, onEnter, onLeave, onClose }: Props) {
  const ref = useRef<HTMLElement>(null)
  const title = useMemo(() => {
    const text = String(note.node.getData('text') ?? '')
    return (note.node.getData('richText') ? plainText(text) : text) || '节点备注'
  }, [note.node])

  useLayoutEffect(() => {
    const card = ref.current!
    const bounds = canvas.getBoundingClientRect()
    // On phones the drawer floats over the canvas instead of reducing its width.
    const drawer = canvas.parentElement?.querySelector('.map-panel')?.getBoundingClientRect()
    const left = Math.max(0, bounds.left) + 10
    const bottomDrawer = drawer && drawer.left <= bounds.left + 5
    const right = Math.min(window.innerWidth, bounds.right, !bottomDrawer && drawer ? drawer.left : Infinity) - 10
    const top = Math.max(0, bounds.top) + 10
    const bottom = Math.min(window.innerHeight, bounds.bottom, bottomDrawer ? drawer.top : Infinity) - 10
    const size = note.node.getNodeIconSize('noteIcon') * scale
    const center = note.left + size / 2
    const above = note.bottom - size - top - 9
    const below = bottom - note.bottom - 9
    const availableWidth = right - left
    if (availableWidth < 120 || bottom - top < 84) {
      card.hidden = true
      return
    }
    card.hidden = false
    card.style.width = Math.min(344, availableWidth) + 'px'
    card.style.maxHeight = 'min(320px, 45dvh)'
    const flip = below < card.offsetHeight && above > below
    const space = Math.max(84, flip ? above : below)
    const x = Math.max(left, Math.min(center - 32, right - card.offsetWidth))
    card.style.maxHeight = `min(320px, 45dvh, ${space}px)`
    card.style.left = x + 'px'
    const y = flip ? note.bottom - size - card.offsetHeight - 9 : note.bottom + 9
    card.style.top = Math.max(top, Math.min(y, bottom - card.offsetHeight)) + 'px'
    card.style.setProperty('--tip-x', Math.min(card.offsetWidth - 18, Math.max(18, center - x)) + 'px')
    card.dataset.side = flip ? 'above' : 'below'
  }, [note, canvas, scale])

  useEffect(() => {
    function outside(event: PointerEvent) {
      const target = event.target
      if (target instanceof Element && !ref.current?.contains(target) && !target.closest('.smm-node-note')) onClose()
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
    }
  }, [onClose])

  return <aside ref={ref} className="note-card" aria-label={`节点备注 · ${title}`}
    onMouseEnter={onEnter} onMouseLeave={onLeave} onWheel={event => event.stopPropagation()}>
    <header>
      <StickyNote size={16} aria-hidden="true" />
      <strong title={title}>{title}</strong>
      <button type="button" onClick={onClose} title="关闭备注" aria-label="关闭备注"><X size={14} /></button>
    </header>
    <div className="note-body" key={String(note.node.getData('uid'))}><NoteMarkdown source={note.text} /></div>
  </aside>
}
