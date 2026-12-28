import { bindCanvasPan } from '../mindmap/canvasPan'
import { useEffect, useRef, useState } from 'react'
import type { MindMapInstance, RenderNode } from 'simple-mind-map'
import type { CanvasScene } from '../mindmap/reading'
import { createMindMap } from '../mindmap/engine'
import { NoteCard, type NotePreview } from './NoteCard'

interface Props {
  data: CanvasScene
  /** Remount the canvas when this changes (opening a different map). */
  sceneKey: string
  locateOnOpen: boolean
  onReady: (api: MindMapInstance) => void
  onChange: () => void
}

const viewPadding = 18

function revealExpandedNode(api: MindMapInstance, canvas: DOMRect, uid: string) {
  const node = api.renderer.findNodeByUid(uid)
  if (!node?.group || !node.children.length) return
  const boxes = [node, ...node.children].flatMap(child =>
    child.group ? [child.group.node.getBoundingClientRect()] : [])
  const middleChild = boxes[Math.floor(boxes.length / 2)]
  // Keep the zoom level while reading. For a very large branch, reveal its middle child.
  function offset(low: 'left' | 'top', high: 'right' | 'bottom') {
    const start = canvas[low] + viewPadding
    const end = canvas[high] - viewPadding
    let first = boxes[0][low]
    let last = boxes[0][high]
    for (const rect of boxes) {
      first = Math.min(first, rect[low])
      last = Math.max(last, rect[high])
    }
    if (last - first > end - start) {
      first = middleChild[low]
      last = middleChild[high]
    }
    if (first < start) return start - first
    return Math.min(0, end - last)
  }
  api.view.translateXY(offset('left', 'right'), offset('top', 'bottom'))
}

export function MindMapCanvas({ data, sceneKey, locateOnOpen, onReady, onChange }: Props) {
  const elRef = useRef<HTMLDivElement | null>(null)
  const onReadyRef = useRef(onReady)
  const onChangeRef = useRef(onChange)
  const sceneRef = useRef({ data, locateOnOpen })
  const [note, setNote] = useState<(NotePreview & { canvas: HTMLElement; scale: number }) | null>(null)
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
    sceneRef.current = { data, locateOnOpen }
  }, [onReady, onChange, data, locateOnOpen])

  useEffect(() => {
    const el = elRef.current
    if (!el) return
    const scene = sceneRef.current

    const dismiss = () => {
      keepOpen()
      setNote(null)
    }
    const api = createMindMap({
      el, data: scene.data,
      notes: {
        show(text, left, bottom, node) {
          keepOpen()
          setNote(current => current?.pinned ? current : {
            text: String(text), left, bottom, node, pinned: false, canvas: el, scale: api.view.scale,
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
        text: String(node.getData('note')), left, bottom: top, node, pinned: true, canvas: el, scale: api.view.scale,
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

    const handleChange = () => {
      onChangeRef.current()
    }
    api.on('data_change', handleChange)

    const compact = window.matchMedia('(max-width: 720px), (max-height: 500px) and (orientation: landscape)')
    let small = compact.matches
    let width = el.clientWidth
    let panel = !!el.parentElement?.querySelector('.map-panel')
    let needsFit = !scene.data.view && !scene.locateOnOpen
    let checkImportedView = small && !!scene.data.view && !scene.data.restoredPosition && !scene.locateOnOpen
    let expandedUid = ''
    const onCommand = (name: unknown, target: unknown, expand: unknown) => {
      if (name === 'SET_NODE_EXPAND') {
        expandedUid = expand ? String((target as RenderNode).getData('uid')) : ''
      } else if (name === 'EXPAND_ALL' || name === 'UNEXPAND_TO_LEVEL') {
        needsFit = true
      } else if (name === 'GO_TARGET_NODE') {
        needsFit = false
        checkImportedView = false
        expandedUid = ''
      }
    }
    const fitNewLayout = () => { if (small) needsFit = true }
    const fitIfNeeded = () => {
      if ((!needsFit && !checkImportedView && !expandedUid) ||
        !api.renderer.root?.group || el.clientWidth < 60 || el.clientHeight < 60) return
      const canvas = el.getBoundingClientRect()
      if (checkImportedView) {
        const bounds = el.querySelector('.smm-container')?.getBoundingClientRect()
        if (bounds && (bounds.left < canvas.left || bounds.right > canvas.right ||
          bounds.top < canvas.top || bounds.bottom > canvas.bottom)) needsFit = true
        checkImportedView = false
      }
      if (needsFit) api.view.fit(undefined, false, viewPadding)
      else if (expandedUid) revealExpandedNode(api, canvas, expandedUid)
      needsFit = false
      expandedUid = ''
    }
    api.on('afterExecCommand', onCommand)
    api.on('layout_change', fitNewLayout)
    api.on('view_theme_change', fitNewLayout)
    api.on('node_tree_render_end', fitIfNeeded)
    const ro = new ResizeObserver(() => {
      // React can detach the canvas before the passive cleanup disconnects this observer.
      if (!el.isConnected || !el.clientWidth || !el.clientHeight) return
      const hasPanel = !!el.parentElement?.querySelector('.map-panel')
      if (small !== compact.matches || (small && (width !== el.clientWidth || panel !== hasPanel))) needsFit = true
      small = compact.matches
      width = el.clientWidth
      panel = hasPanel
      // resize queues a new tree. Fitting the previous positions shifts the map off screen.
      api.resize()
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
      api.off('afterExecCommand', onCommand)
      api.off('layout_change', fitNewLayout)
      api.off('view_theme_change', fitNewLayout)
      api.off('node_tree_render_end', fitIfNeeded)
      api.off('data_change', handleChange)
      api.destroy()
    }
  }, [sceneKey])

  return <>
    <div ref={elRef} className="mind-canvas" />
    {note && <NoteCard note={note} canvas={note.canvas} scale={note.scale}
      onEnter={keepOpen} onLeave={hideSoon} onClose={() => setNote(null)} />}
  </>
}
