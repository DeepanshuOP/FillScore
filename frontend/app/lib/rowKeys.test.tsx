import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { moveRowFocus } from './rowKeys'

describe('moveRowFocus', () => {
  let host: HTMLDivElement, root: ReturnType<typeof createRoot>
  beforeEach(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    // the second row cannot be opened, so the keys pass over it
    await act(async () => root.render(
      <ul>
        <li id="a" tabIndex={0} onKeyDown={moveRowFocus}>a</li><li id="b">b</li>
        <li id="c" tabIndex={0} onKeyDown={moveRowFocus}>c<button id="in">x</button></li><li id="d" tabIndex={0} onKeyDown={moveRowFocus}>d</li>
      </ul>))
  })
  afterEach(async () => { await act(async () => root.unmount()); host.remove() })
  const press = (key: string) => act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
  const at = () => document.activeElement?.id

  it('moves between rows that open, and stops at both ends', async () => {
    document.getElementById('a')!.focus()
    await press('ArrowUp'); expect(at()).toBe('a')
    await press('ArrowDown'); expect(at()).toBe('c')
    await press('End'); expect(at()).toBe('d')
    await press('ArrowDown'); expect(at()).toBe('d')
    await press('Home'); expect(at()).toBe('a')
  })
  it('leaves the keys of a button inside a row alone', async () => {
    document.getElementById('in')!.focus()
    await press('ArrowDown'); expect(at()).toBe('in')
  })
})
