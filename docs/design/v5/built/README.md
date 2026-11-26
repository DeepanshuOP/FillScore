# Design v5, as built (production build, 2026-11-26)

Sixteen JPEGs of `next build` + `next start`, made by `frontend/e2e-shots/built5.ts` (`npx tsx e2e-shots/built5.ts` against a production server on port 3101).
Every API answer comes from the offline demo fixtures (`e2e-shots/mock.ts`: demo-moderate, a synthetic trader on real January 2024 prices); no database and no network.
The receipt images open the first order whose stored public trades are in the committed window (`ml-service/demo_v2/out/demo-moderate/prints.json`), so the price chart is drawn.
A page taller than 2,200 px is captured as its first screen only; shorter pages are captured whole.

| File | Screen | Viewport, theme |
|---|---|---|
| `landing-1440-light.jpg` | Landing: headline and the ticker tape | 1440, light |
| `home-1440-light.jpg` | Home: four tiles, Costliest orders, Where the cost came from, Ask | 1440, light |
| `costs-1440-light.jpg` | Costs: parts of the total, order types, grade, estimate, scope | 1440, light |
| `orders-1440-light.jpg` | Orders: the ledger | 1440, light |
| `receipt-1440-light.jpg` | An order's receipt with the public-trades price chart | 1440, light |
| `fills-1440-light.jpg` | Fills | 1440, light |
| `ai-review-1440-light.jpg` | AI review (recorded demo run) | 1440, light |
| `reports-1440-light.jpg` | Reports | 1440, light |
| `check-1440-light.jpg` | Check an exchange export | 1440, light |
| `settings-1440-light.jpg` | Settings (signed-in fixture) | 1440, light |
| `home-1440-dark.jpg`, `costs-1440-dark.jpg`, `receipt-1440-dark.jpg` | Home, Costs, receipt | 1440, dark |
| `home-390-phone.jpg`, `costs-390-phone.jpg`, `receipt-390-phone.jpg` | Home, Costs, receipt | 390, light |

What these images do not show: a real signed-in account's data (none has been scored), screens other than these ten, or the pages in motion.
