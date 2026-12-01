import { useEffect, useRef, type ReactNode } from 'react'

const ALLOWED = new Set(['UL', 'OL', 'LI', 'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U'])
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE'])

/** Keeps only simple formatting (bold, italic, underline, lists, line breaks) and strips everything else, including every attribute. */
export function sanitizeRich(html: string | null | undefined): string {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const walk = (node: Node): Node[] => {
    const out: Node[] = []
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        out.push(document.createTextNode(child.textContent ?? ''))
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element
        if (DROP.has(el.tagName)) return
        const kids = walk(el)
        if (ALLOWED.has(el.tagName)) {
          const clean = document.createElement(el.tagName.toLowerCase())
          kids.forEach((k) => clean.appendChild(k))
          out.push(clean)
        } else if (el.tagName === 'DIV') {
          // Editors wrap lines in divs. Keep the line break, drop the wrapper.
          const p = document.createElement('p')
          kids.forEach((k) => p.appendChild(k))
          out.push(p)
        } else {
          out.push(...kids)
        }
      }
    })
    return out
  }
  const box = document.createElement('div')
  walk(doc.body).forEach((n) => box.appendChild(n))
  return box.innerHTML
}

/** True when there is no visible text, for example only empty bullets. */
export function isBlankRich(html: string | null | undefined): boolean {
  const box = document.createElement('div')
  box.innerHTML = sanitizeRich(html)
  return (box.textContent ?? '').trim() === ''
}

export function RichView({ html, className = '' }: { html: string | null | undefined; className?: string }) {
  const clean = sanitizeRich(html)
  if (!clean) return null
  return <div className={`rich ${className}`} dangerouslySetInnerHTML={{ __html: clean }} />
}

const EMPTY_LIST = '<ul><li><br></li></ul>'

/** A small what-you-see-is-what-you-get editor. A new, empty editor starts as a bullet list. */
export function RichEditor({ value, onChange, label }: { value: string; onChange: (html: string) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const initial = sanitizeRich(value)
    el.innerHTML = initial && !isBlankRich(initial) ? initial : EMPTY_LIST
    // Only set once. The editor owns its content afterwards so the cursor never jumps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function emit() {
    const el = ref.current
    if (!el) return
    onChange(isBlankRich(el.innerHTML) ? '' : sanitizeRich(el.innerHTML))
  }

  function run(cmd: string) {
    ref.current?.focus()
    document.execCommand(cmd)
    emit()
  }

  const btn = 'min-h-[40px] min-w-[40px] rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold hover:bg-slate-50'
  // onMouseDown keeps the text selection while a toolbar button is pressed.
  const tool = (cmd: string, text: ReactNode, aria: string, extra = '') => (
    <button type="button" aria-label={aria} title={aria} className={`${btn} ${extra}`} onMouseDown={(e) => e.preventDefault()} onClick={() => run(cmd)}>
      {text}
    </button>
  )

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-1.5 rounded-t-xl border border-b-0 border-slate-300 bg-slate-50 p-1.5">
        {tool('bold', 'B', 'Bold', 'font-extrabold')}
        {tool('italic', 'I', 'Italic', 'italic')}
        {tool('underline', 'U', 'Underline', 'underline')}
        {tool('insertUnorderedList', '• List', 'Bulleted list')}
        {tool('insertOrderedList', '1. List', 'Numbered list')}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          // Paste as plain text so nothing odd comes in from other pages.
          e.preventDefault()
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
        }}
        className="rich min-h-[140px] w-full rounded-b-xl border border-slate-300 bg-white px-3 py-2 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
      />
    </div>
  )
}
