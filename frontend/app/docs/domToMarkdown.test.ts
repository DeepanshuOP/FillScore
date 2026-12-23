import { describe, expect, it } from 'vitest'
import { domToMarkdown } from './domToMarkdown'
import { slug } from './slug'

const page = (html: string) => { const d = document.createElement('main'); d.innerHTML = html; return d }

describe('a docs page as Markdown', () => {
  it('headings, text, code, links and lists; buttons are left out', () => {
    const md = domToMarkdown(page(
      '<h1>Quickstart</h1><p>Read <code>x</code> at <a href="https://example.com/a">the page</a>.</p>'
      + '<div data-nocopy=""><button>Copy</button></div><h2>1. Make a key</h2><ul><li>one</li><li><strong>two</strong></li></ul>'
      + '<pre data-file="a.sh">line 1\n  line 2\n</pre>'))
    expect(md).toBe('# Quickstart\n\nRead `x` at [the page](https://example.com/a).\n\n## 1. Make a key\n\n- one\n- **two**\n\na.sh\n\n```\nline 1\n  line 2\n```\n')
  })
  it('a table keeps its header row', () => {
    const md = domToMarkdown(page('<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>'))
    expect(md).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n')
  })
  it('a heading address drops punctuation', () => {
    expect(slug('1. Make a key')).toBe('1-make-a-key')
    expect(slug('What `x_y` returns?')).toBe('what-x-y-returns')
  })
})
