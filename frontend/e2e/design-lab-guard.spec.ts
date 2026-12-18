import { expect, test } from '@playwright/test'

/**
 * M8 phase 2a: the design lab answers 404 in a production build. This suite runs the production build without
 * DESIGN_LAB, exactly as a deployed site would run. (playwright.lab.config.ts runs the lab with DESIGN_LAB=1.)
 */
// design v2: the lab now holds the chosen hero and overview of the prototype round; /design-lab/fonts was removed
// (it stays in the list: a removed path must also not be served).
// design v3: the v2 round (/design-lab/dashboard, /design-lab/hero) was deleted; they stay in the list, and the v3 pages join it.
// IA v4 (2026-11-22, fifth order): the prototype pages join the list. The prototype was deleted when IA v4 was built (2026-11-23, sixth
// order, step 3: production replaced it); its paths stay in the list, as a removed path must also not be served.
for (const path of ['/design-lab', '/design-lab/dashboard', '/design-lab/hero', '/design-lab/fonts', '/design-lab/v3', '/design-lab/v3/tape/overview',
  '/design-lab/ia4', '/design-lab/ia4/site', '/design-lab/ia4/app',
  // design v5 (2026-11-24, step 6): the prototype's pages
  '/design-lab/v5', '/design-lab/v5/app', '/design-lab/v5/app/overview', '/design-lab/v5/app/orders', '/design-lab/v5/app/fills', '/design-lab/v5/app/check',
  // order 2026-12-17 (B0c): every page the v3 round still has in the tree, the type specimen first (the one a visitor could guess)
  '/design-lab/v3/specimen', '/design-lab/v3/tape/hero', '/design-lab/v3/tape/receipt', '/design-lab/v3/tape/tokens',
  '/design-lab/v3/grid/hero', '/design-lab/v3/grid/overview', '/design-lab/v3/grid/receipt', '/design-lab/v3/grid/tokens',
  // design v6 (order 2026-12-18, D3): the three direction prototypes, their Home screens and the index. Deleted on 2026-12-18 (v7 step 1);
  // the paths stay in the list, as a removed path must also not be served.
  '/design-lab/v6', '/design-lab/v6/a', '/design-lab/v6/b', '/design-lab/v6/c', '/design-lab/v6/a/app', '/design-lab/v6/b/app', '/design-lab/v6/c/app',
  // design v7 (order 2026-12-18, step 5): the index, the storyboard, and the two route handlers that serve files (they do not pass through
  // the lab layout, so each answers 404 by itself; the names are real files, so a 404 here is the guard and not a missing file).
  '/design-lab/v7', '/design-lab/v7/storyboard', '/design-lab/v7/storyboard/frames/sb-1-day.png', '/design-lab/v7/tiles/manifest.json',
  '/design-lab/v7/tiles/day24h.bin', '/design-lab/v7/tiles/month.json',
  // design v8 (order 2026-12-19): the index, the system page, the home hero and the app Home. The poster images are served by a route
  // handler of their own (it checks the lab flag itself), so one is listed too.
  '/design-lab/v8', '/design-lab/v8/system', '/design-lab/v8/home', '/design-lab/v8/app', '/design-lab/v8/poster/poster-light-wide.webp', '/design-lab/v8/poster/poster-dark-tall.webp']) {
  test(`${path} is not found in production`, async ({ request }) => {
    const res = await request.get(path)
    expect(res.status()).toBe(404)
    expect(await res.text()).not.toContain('data-ui-lab')
  })
}
