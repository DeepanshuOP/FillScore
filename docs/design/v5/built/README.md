# Design v5, as built (production build, 2026-11-26, second order: landing, receipt sheet, Fills, Check, Home, AI review)

Sixteen JPEGs of `next build` + `next start`, made by `frontend/e2e-shots/built5.ts` (`npx tsx e2e-shots/built5.ts` against a production server on port 3101).
Every API answer comes from the offline demo fixtures (`e2e-shots/mock.ts`: demo-moderate, a synthetic trader on real January 2024 prices); no database and no network.
The receipt images open the first order whose stored public trades are in the committed window (`ml-service/demo_v2/out/demo-moderate/prints.json`), so the price chart is drawn.
A page taller than 2,200 px is captured as its first screen only; shorter pages are captured whole.

| File | Screen | Viewport, theme |
|---|---|---|
| `landing-1440-light.jpg` | Landing: headline and sentence, the receipt of one demo order, the three steps | 1440, light |
| `home-1440-light.jpg` | Home: period in the header sentence, four tiles, Costliest orders, Where the cost came from, the Ask card | 1440, light |
| `costs-1440-light.jpg` | Costs: parts of the total, order types, grade, estimate, scope | 1440, light |
| `orders-1440-light.jpg` | Orders: the ledger | 1440, light |
| `receipt-1440-light.jpg` | An order's receipt as the side sheet, with the public-trades chart beside it | 1440, light |
| `fills-1440-light.jpg` | Fills: cards, chips, table | 1440, light |
| `ai-review-1440-light.jpg` | AI review of a demo account: the recorded run, opened without a click | 1440, light |
| `reports-1440-light.jpg` | Reports | 1440, light |
| `check-1440-light.jpg` | Check an exchange export, signed out | 1440, light |
| `settings-1440-light.jpg` | Settings (signed-in fixture) | 1440, light |
| `home-1440-dark.jpg`, `receipt-1440-dark.jpg` | Home, receipt | 1440, dark |
| `home-390-phone.jpg`, `receipt-390-phone.jpg` | Home, receipt (full-screen sheet) | 390, light |
| `fills-390-phone.jpg`, `check-390-phone.jpg` | Fills (row cards), Check | 390, light |

What these images do not show: a real signed-in account's data (none has been scored), screens other than these ten, or the pages in motion.
