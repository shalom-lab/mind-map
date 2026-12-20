import { bindCanvasPan } from '../mindmap/canvasPan'
import { useEffect, useRef, useState } from 'react'
import type { MindMapInstance, RenderNode } from 'simple-mind-map'
import type { MindMapFullData } from '../types/map'
import { createMindMap } from '../mindmap/engine'
import { NoteCard, type NotePreview } from './NoteCard'

interface Props {
  data: MindMapFullData
  /** Remount the canvas when this changes (opening a different map). */
  sceneKey: string
  locateOnOpen: boolean
  onReady: (api: MindMapInstance) => void
  onChange: () => void
}

export function MindMapCanvas({ data, sceneKey, locateOnOpen, onReady, onChange }: Props) {
  const elRef = useRef<HTMLDivElement | null>(null)
  const apiRef = useRef<MindMapInstance | null>(null)
  const onReadyRef = useRef(onReady)
  const onChangeRef = useRef(onChange)
  const dataRef = useRef(data)
  const [note, setNote] = useState<NotePreview | null>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const keepOpen = () => window.clearTimeout(hideTimer.current)
  const hideSoon = () => {
    keepOpen()
    hideTimer.current = window.setTimeout(() => {
      if (elRef.current?.parentElement?.querySelector('.note-card:hover')) return
      setNote(current => current?.pinned ? current : null)
    }, 240)
  }

  useEffect(() => {
    onReadyRef.current = onReady
    onChangeRef.current = onChange
    dataRef.current = data
  }, [onReady, onChange, data])

  useEffect(() => {
    const el = elRef.current
    if (!el) return

    const dismiss = () => {
      keepOpen()
      setNote(null)
    }
    const api = createMindMap({
      el, data: dataRef.current,
      notes: {
        show(text, left, bottom, node) {
          keepOpen()
          setNote(current => current?.pinned ? current : {
            text: String(text), left, bottom, node, pinned: false,
          })
        },
        hide: hideSoon,
      },
    })
    const toggleNote = (target: unknown, event: unknown) => {
      if (event instanceof MouseEvent) event.stopPropagation()
      const node = target as RenderNode
      const { left, top } = node.getNoteContentPosition()
      keepOpen()
      setNote(current => current?.pinned && current.node === node ? null : {
        text: String(node.getData('note')), left, bottom: top, node, pinned: true,
      })
    }
    api.on('node_note_click', toggleNote)
    api.on('view_data_change', dismiss)
    api.on('node_tree_render_start', dismiss)
    api.on('resize', dismiss)
    const jump = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.ctrlKey || event.metaKey || event.shiftKey) return
      const anchor = event.target.closest('a')
      const link = anchor?.getAttribute('href') || anchor?.getAttribute('xlink:href')
      if (!link || !link.startsWith(location.origin + location.pathname + '#')) return
      const params = new URLSearchParams(new URL(link).hash.slice(1))
      if (params.get('map') !== sceneKey) return
      event.preventDefault()
      event.stopPropagation()
      const uid = params.get('node')
      if (uid) api.execCommand('GO_TARGET_NODE', uid)
      else if (api.renderer.root) api.renderer.moveNodeToCenter(api.renderer.root, false)
    }
    el.addEventListener('click', jump, true)
    const unbindPan = bindCanvasPan(el, api)
    apiRef.current = api

    const handleChange = () => {
      onChangeRef.current()
    }
    api.on('data_change', handleChange)

    const compact = window.matchMedia('(max-width: 720px)')
    let small = compact.matches
    let fitOnOpen = small && !dataRef.current.view && !locateOnOpen
    const fitIfNeeded = () => {
      if (!fitOnOpen || !api.renderer.root?.group || !el.clientWidth) return
      fitOnOpen = false
      api.view.fit()
    }
    api.on('node_tree_render_end', fitIfNeeded)
    const ro = new ResizeObserver(() => {
      api.resize()
      if (small !== compact.matches) {
        small = compact.matches
        fitOnOpen = true
      }
      fitIfNeeded()
    })
    ro.observe(el)

    onReadyRef.current(api)

    return () => {
      keepOpen()
      api.off('node_note_click', toggleNote)
      api.off('view_data_change', dismiss)
      api.off('node_tree_render_start', dismiss)
      api.off('resize', dismiss)
      unbindPan()
      el.removeEventListener('click', jump, true)
      ro.disconnect()
      api.off('node_tree_render_end', fitIfNeeded)
      api.off('data_change', handleChange)
      api.destroy()
      if (apiRef.current === api) apiRef.current = null
    }
  }, [sceneKey])

  return <>
    <div ref={elRef} className="mind-canvas" />
    {note && <NoteCard note={note} canvas={elRef.current!} scale={apiRef.current!.view.scale}
      onEnter={keepOpen} onLeave={hideSoon} onClose={() => setNote(null)} />}
  </>
}
