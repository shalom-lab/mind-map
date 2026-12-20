import { emojiIconList } from './nodeEmoji'
import { NodeMarkers } from './nodeMarkers'
import { curated } from './themes'
import MiniMap from 'simple-mind-map/src/plugins/MiniMap.js'
import Search from 'simple-mind-map/src/plugins/Search.js'
import Demonstrate from 'simple-mind-map/src/plugins/Demonstrate.js'
import MindMap, { type MindMapInstance, type RenderNode } from 'simple-mind-map'
import Themes from 'simple-mind-map-plugin-themes'
import Drag from 'simple-mind-map/src/plugins/Drag.js'
import Export from 'simple-mind-map/src/plugins/Export.js'
import ExportPDF from 'simple-mind-map/src/plugins/ExportPDF.js'
import ExportXMind from 'simple-mind-map/src/plugins/ExportXMind.js'
import KeyboardNavigation from 'simple-mind-map/src/plugins/KeyboardNavigation.js'
import Select from 'simple-mind-map/src/plugins/Select.js'
import TouchEvent from 'simple-mind-map/src/plugins/TouchEvent.js'
import type { MindMapFullData } from '../types/map'

import Painter from 'simple-mind-map/src/plugins/Painter.js'
import AssociativeLine from 'simple-mind-map/src/plugins/AssociativeLine.js'
import OuterFrame from 'simple-mind-map/src/plugins/OuterFrame.js'

import RichText from 'simple-mind-map/src/plugins/RichText.js'
import Formula from 'simple-mind-map/src/plugins/Formula.js'

class LiteralSearch extends Search {
  getReplacedText(node: unknown, search: string, replacement: string): string {
    const escaped = search.split('').map(char => /[\w\s]/u.test(char) ? char : '\\u' + char.charCodeAt(0).toString(16).padStart(4,'0')).join('')
    return super.getReplacedText(node, escaped, replacement.replaceAll('$', () => '$$'))
  }
}

let pluginsReady = false

export function ensurePlugins(): void {
  if (pluginsReady) return
  Themes.init(MindMap)
  for (const theme of curated) MindMap.defineTheme(theme.value, theme.config)
  const register = MindMap.usePlugin.bind(MindMap)
  MindMap.extendNodeDataNoStylePropList(['taskDone', 'numberChildren'])
  register(NodeMarkers)
  register(RichText)
  register(Formula)
  register(MiniMap)
  register(LiteralSearch)
  register(Demonstrate)
  register(Painter)
  register(AssociativeLine)
  register(OuterFrame)
  register(Drag)
  register(Select)
  register(Export)
  register(ExportPDF)
  register(ExportXMind)
  register(TouchEvent)
  register(KeyboardNavigation)
  pluginsReady = true
}

export type CreateMindMapInput = {
  el: HTMLElement
  data: MindMapFullData
  notes: {
    show: (text: string, left: number, bottom: number, node: RenderNode) => void
    hide: () => void
  }
}

export function createMindMap({ el, data, notes }: CreateMindMapInput): MindMapInstance {
  ensurePlugins()
  const api: MindMapInstance = new MindMap({
    el,
    data: data.root,
    layout: data.layout || 'mindMap',
    theme: data.theme?.template || 'default',
    themeConfig: data.theme?.config || {},
    viewData: data.view || undefined,
    readonly: false,
    iconList: emojiIconList,
    customNoteContentShow: notes,
    noteIcon: {
      icon: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
        <path fill="#eeedff" stroke="#6359d7" stroke-width="1.7" d="M6 3h12a3 3 0 0 1 3 3v9l-6 6H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z"/>
        <path fill="#6359d7" d="M14 21v-4a3 3 0 0 1 3-3h4Z"/>
        <path stroke="#5145bc" stroke-width="1.9" stroke-linecap="round" d="M7.5 8.5h9m-9 4h5"/>
      </svg>`,
    },
    errorHandler(code: string, error: unknown) {
      if (code === 'read_clipboard_error') {
        if (api.renderer.beingCopyData?.length) {
          api.execCommand('PASTE_NODE', api.renderer.beingCopyData)
        } else {
          api.emit('clipboard_notice', '无法读取剪贴板。请允许浏览器读取，或先在导图中复制节点。')
        }
      } else console.error(code, error)
    },
  })
  return api
}

export const EXPORT_FORMATS = [
  { value: 'png', label: 'PNG 图片' },
  { value: 'jpg', label: 'JPG 图片' },
  { value: 'svg', label: 'SVG 矢量图' },
  { value: 'pdf', label: 'PDF' },
  { value: 'json', label: 'JSON' },
  { value: 'smm', label: 'SMM' },
  { value: 'txt', label: '纯文本大纲（TXT）' },
  { value: 'md', label: 'Markdown' },
  { value: 'xmind', label: 'XMind' },
] as const

export type ExportFormat = (typeof EXPORT_FORMATS)[number]['value']
