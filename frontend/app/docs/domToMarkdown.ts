/**
 * The text of a docs page as Markdown, for "Copy page". It reads the rendered page, so what is copied is what is shown. Elements marked
 * `data-nocopy` (buttons, tab labels) are left out. A code block is copied as it is, with the file name from `data-file` above it.
 */
export function domToMarkdown(root: Element): string {
  const inline = (node: Node): string => {
    if (node.nodeType === 3) return (node.textContent ?? '').replace(/\s+/g, ' ')
    if (node.nodeType !== 1) return ''
    const el = node as Element
    if (el.hasAttribute('data-nocopy')) return ''
    const inner = [...el.childNodes].map(inline).join('')
    if (el.tagName === 'CODE') return `\`${inner}\``
    if (el.tagName === 'STRONG') return `**${inner}**`
    if (el.tagName === 'A') return `[${inner}](${(el as HTMLAnchorElement).href})`
    return inner
  }
  const out: string[] = []
  const walk = (el: Element) => {
    if (el.hasAttribute('data-nocopy')) return
    const level = /^H([1-6])$/.exec(el.tagName)
    if (level) out.push(`${'#'.repeat(Number(level[1]))} ${inline(el).trim()}`)
    else if (el.tagName === 'P') out.push(inline(el).trim())
    else if (el.tagName === 'PRE') {
      const file = el.getAttribute('data-file')
      out.push(`${file ? `${file}\n\n` : ''}\`\`\`\n${(el.textContent ?? '').replace(/\n+$/, '')}\n\`\`\``)
    } else if (el.tagName === 'UL' || el.tagName === 'OL') {
      out.push([...el.children].map((li, i) => `${el.tagName === 'OL' ? `${i + 1}.` : '-'} ${inline(li).trim()}`).join('\n'))
    } else if (el.tagName === 'TABLE') {
      const rows = [...el.querySelectorAll('tr')].map((tr) => `| ${[...tr.children].map((c) => inline(c).trim()).join(' | ')} |`)
      const cols = el.querySelector('tr')?.children.length ?? 0
      out.push([rows[0], `|${' --- |'.repeat(cols)}`, ...rows.slice(1)].join('\n'))
    } else [...el.children].forEach(walk)
  }
  walk(root)
  return `${out.filter(Boolean).join('\n\n')}\n`
}
