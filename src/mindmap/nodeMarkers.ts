import { SVG } from '@svgdotjs/svg.js'
import type { MindMapInstance, RenderNode } from 'simple-mind-map'
import type { MindMapNode } from '../types/map'

type MarkerOptions = { branchIndex?: number }
type MarkerNode = RenderNode & { opt: MarkerOptions }

export function setMarker(api: MindMapInstance, node: RenderNode, data: Record<string, unknown>) {
  api.execCommand('SET_NODE_DATA', node, data)
  api.render()
}

// Derive numbers during layout so moving or inserting siblings keeps them in order.
export class NodeMarkers {
  static instanceName = 'nodeMarkers'

  constructor({ mindMap }: { mindMap: MindMapInstance }) {
    mindMap.nodeInnerPrefixList.push({
      name: 'mapMarker',
      createNodeData({ parent, index }: { parent?: MindMapNode; index: number }) {
        return ['branchIndex', parent?.data.numberChildren ? index + 1 : undefined]
      },
      updateNodeData(node: MarkerNode, next: MarkerOptions) {
        if (node.opt.branchIndex === next.branchIndex) return false
        node.opt.branchIndex = next.branchIndex
        return true
      },
      createContent(node: MarkerNode) {
        const index = node.opt.branchIndex
        const checked = node.getData('taskDone')
        if (!index && typeof checked !== 'boolean') return null
        const labelWidth = index ? 12 + String(index).length * 7 : 0
        const width = labelWidth + (typeof checked === 'boolean' ? 18 : 0)
        const icon = SVG().size(width, 18)
        if (index) {
          icon.rect(labelWidth - 2, 18).radius(5).fill('#e6e6ff')
          icon.plain(String(index)).font({ size: 11, weight: 600 }).fill('#4942af').center((labelWidth - 2) / 2, 9)
        }
        if (typeof checked === 'boolean') {
          const box = icon.group().translate(labelWidth, 0).attr({
            cursor: 'pointer', role: 'checkbox', 'aria-label': '节点待办', 'aria-checked': String(checked),
          })
          box.rect(15, 15).move(1.5, 1.5).radius(4).fill(checked ? '#13966c' : '#ffffff')
            .stroke({ color: checked ? '#13966c' : '#969db4', width: 1.4 })
          if (checked) box.path('M5 9L8 12L13 6').fill('none').stroke({ color: '#fff', width: 2 })
          box.on('click', event => {
            event.stopPropagation()
            if (!mindMap.getConfig('readonly')) setMarker(mindMap, node, { taskDone: !checked })
          })
          box.on('dblclick', event => event.stopPropagation())
        }
        return { node: icon, width, height: 18 }
      },
    })
  }
}
