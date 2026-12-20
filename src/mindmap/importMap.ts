import { validateTree } from './validateTree'
import { fromMarkdown } from 'mdast-util-from-markdown'
import type { Content } from 'mdast'
import { normalizeFullData, titleFromNode, type MindMapNode } from '../types/map'

function textOf(part: Content): string {
  if (part.type === 'break') return '\n'
  if ('value' in part) return part.value
  if ('children' in part) return part.children.map(textOf).join('')
  return part.type === 'image' ? part.alt ?? '' : ''
}

function inlineHtml(part: Content): string {
  if (part.type === 'strong') return '<strong>' + part.children.map(inlineHtml).join('') + '</strong>'
  if (part.type === 'emphasis') return '<em>' + part.children.map(inlineHtml).join('') + '</em>'
  if ('children' in part) return part.children.map(inlineHtml).join('')
  return textOf(part).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\n', '<br>')
}

function markdownData(part: Content, listItem: boolean): MindMapNode['data'] {
  const text = textOf(part)
  const task = listItem && /^\[([ xX])\]\s+/.exec(text)
  const data: MindMapNode['data'] = { text: task ? text.slice(task[0].length) : text }
  if (task) data.taskDone = task[1].toLowerCase() === 'x'
  if ('children' in part) {
    const link = part.children.find(child => child.type === 'link')
    if (link?.type === 'link' && /^https?:\/\//i.test(link.url)) data.hyperlink = link.url
    if (part.children.some(child => child.type === 'strong' || child.type === 'emphasis')) {
      const html = inlineHtml(part)
      data.text = '<p>' + (task ? html.replace(/^\[[ xX]\]\s+/, '') : html) + '</p>'
      data.richText = true
    }
  }
  if (part.type === 'code') {
    data.text = part.lang ? part.lang + ' 代码' : '代码块'
    const fence = '~'.repeat(Math.max(3, ...Array.from(part.value.matchAll(/~+/g), m => m[0].length + 1)))
    data.note = [fence + (part.lang ?? ''), part.value, fence].join('\n')
  }
  return data
}

export function markdownBranches(markdown: string): MindMapNode[] {
  const branches: MindMapNode[] = []
  const root: MindMapNode = { data: { text: '' }, children: branches }
  const stack = [{ depth: 0, node: root }]
  function append(parent: MindMapNode, part: Content, listItem = false) {
    const child: MindMapNode = { data: markdownData(part, listItem), children: [] }
    parent.children!.push(child)
    return child
  }
  function addPart(parent: MindMapNode, part: Content) {
    if (part.type === 'list') {
      for (const item of part.children) {
        const [first, ...rest] = item.children
        const label = first && first.type !== 'list' ? textOf(first).trim() : ''
        const child = label ? append(parent, first, true) : parent
        for (const block of first?.type === 'list' ? item.children : rest) addPart(child, block)
      }
    } else if (textOf(part).trim()) append(parent, part)
  }
  for (const part of fromMarkdown(markdown.replace(/^\uFEFF/, '')).children) {
    if (part.type === 'heading') {
      if (!textOf(part).trim()) continue
      while (stack.length > 1 && stack.at(-1)!.depth >= part.depth) stack.pop()
      stack.push({ depth: part.depth, node: append(stack.at(-1)!.node, part) })
    } else addPart(stack.at(-1)!.node, part)
  }
  if (!branches.length) throw new Error('Markdown 中没有可导入的内容。')
  return branches
}

export function markdownTree(markdown: string, title: string): MindMapNode {
  const children = markdownBranches(markdown)
  return children.length === 1 ? children[0] : { data: { text: title }, children }
}

export async function readImport(file: File | null, markdown: string) {
  const name = file?.name.replace(/\.[^.]+$/, '') || '导入的导图'
  const ext = file?.name.split('.').pop()?.toLowerCase() ?? 'md'
  let raw
  let title = ''
  if (ext === 'md' || ext === 'markdown') {
    raw = markdownTree(file ? await file.text() : markdown, name)
  } else if (ext === 'xmind' && file) {
    const { default: xmind } = await import('simple-mind-map/src/parse/xmind.js')
    raw = await xmind.parseXmindFile(file)
  } else if ((ext === 'json' || ext === 'smm') && file) {
    try { raw = JSON.parse((await file.text()).replace(/^\uFEFF/, '')) }
    catch { throw new Error('文件内容不是有效的 JSON。') }
    if (raw?.mindMap) {
      title = typeof raw.title === 'string' ? raw.title : ''
      raw = raw.mindMap
    }
  } else throw new Error('请选择 SMM、JSON、XMind 或 Markdown 文件。')
  validateTree(raw?.root ?? raw)
  const mindMap = normalizeFullData(raw)
  return { title: title.trim() || titleFromNode(mindMap.root) || name, mindMap }
}
