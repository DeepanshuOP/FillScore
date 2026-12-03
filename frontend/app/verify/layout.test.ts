// Live-site fixes, step 6 (2026-12-03): /verify is a client page, so its title comes from a server layout beside it. It read the site-wide
// default ("FillScore: an audit of past crypto executions") before. The title names what the page does.
import { describe, expect, it } from 'vitest'
import { metadata } from './layout'

describe('/verify', () => {
  it('has the page title "Check a signed report — FillScore", absolute (not run through a title template)', () => {
    expect(metadata.title).toEqual({ absolute: 'Check a signed report — FillScore' })
  })
})
