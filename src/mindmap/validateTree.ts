import DOMPurify from 'dompurify'
import type { MindMapNode } from '../types/map'

export function validateTree(value: unknown): asserts value is MindMapNode {
  if (!value || typeof value !== 'object' || !('data' in value)) throw new Error('文件缺少节点数据。')
  const { data, children } = value as MindMapNode
  if (typeof data?.text !== 'string') throw new Error('节点缺少文本。')
  if (children !== undefined && !Array.isArray(children)) throw new Error('子节点格式错误。')
  if (data.richText) data.text = DOMPurify.sanitize(data.text, {
    ALLOWED_TAGS: ['p','br','span','strong','b','i','em','u','s','sub','sup'],
    ALLOWED_ATTR: ['class','style','data-value'],
  })
  if (typeof data.hyperlink === 'string' && !/^https?:\/\//i.test(data.hyperlink)) delete data.hyperlink
  if (typeof data.hyperlinkTitle === 'string') data.hyperlinkTitle = data.hyperlinkTitle.replace(/[<>]/g, '')
  // Markdown code blocks and autolinks must round-trip verbatim. Sanitize at display time.
  if (data.note != null && typeof data.note !== 'string') delete data.note
  for (const child of children ?? []) validateTree(child)
}
