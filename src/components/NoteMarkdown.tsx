import { memo, useLayoutEffect, useRef } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

// Keep the source in data.note. Only the rendered copy is converted to DOM.
export const NoteMarkdown = memo(function NoteMarkdown({ source }: { source: string }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = host.current!
    try {
      const html = marked.parse(source, { async: false, gfm: true, breaks: true })
      const content = DOMPurify.sanitize(html, {
        RETURN_DOM_FRAGMENT: true,
        ALLOWED_TAGS: [
          'p', 'br', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr',
          'strong', 'b', 'em', 'i', 'del', 's', 'u', 'sub', 'sup', 'blockquote',
          'ol', 'ul', 'li', 'input', 'code', 'pre', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
        ],
        ALLOWED_ATTR: ['href', 'title', 'start', 'checked', 'type', 'disabled', 'align'],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
      })
      for (const link of Array.from(content.querySelectorAll('a'))) {
        const url = link.getAttribute('href') ?? ''
        if (!/^https?:\/\//i.test(url)) {
          link.replaceWith(...Array.from(link.childNodes))
          continue
        }
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
      }
      for (const input of Array.from(content.querySelectorAll('input'))) {
        if (input.type !== 'checkbox') input.remove()
        else input.disabled = true
      }
      element.replaceChildren(content)
    } catch {
      element.textContent = source
    }
  }, [source])
  return <div className="note-markdown" ref={host} />
})
