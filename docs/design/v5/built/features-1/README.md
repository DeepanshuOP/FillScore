# Server features 1: built images

Eight JPEGs of the production build, made by `frontend/e2e-shots/features1.ts` against the offline demo build (`e2e-shots/mock.ts`).
Demo account `demo-moderate`, light theme. The compared period (16 to 31 January 2024 against the 15 days before it) is computed by the
production `window` and `costByDay` functions over the demo's orders, because the demo holds orders in January 2024 only.

| Image | What it shows |
|---|---|
| `costs-cost-per-day-1440-light.jpg` | Cost per day, whole history, desktop |
| `costs-cost-per-day-compared-1440-light.jpg` | Cost per day, 16 to 31 Jan beside the 15 days before, day by day |
| `costs-cost-per-day-390-phone.jpg` | Cost per day on a phone |
| `costs-period-picker-1440-light.jpg` | The period picker popover (whole history, the month with its order count, custom range, compare switch off) |
| `period-picker-390-phone.jpg` | The same picker as a phone sheet |
| `fills-against-public-1440-light.jpg` | Fills: the column "Against public trades" and the coverage card (503 of 607) |
| `fills-rule-tooltip-1440-light.jpg` | The rule tooltip of the column |
| `fills-against-public-390-phone.jpg` | Fills on a phone: the line on each card, the coverage card |

Regenerate: serve the production build on port 3101, then `npx tsx e2e-shots/features1.ts` from `frontend/`.
