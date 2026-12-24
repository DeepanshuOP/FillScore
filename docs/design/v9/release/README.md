# Images of design v9 (README and launch texts)

Nine JPEGs of the production build of 2026-12-24, Chromium, light theme. Script: `frontend/e2e-shots/readme.ts`. Nothing ran behind the site: the
demo accounts are answered by the stored API answers (`frontend/app/lib/demo/answers`), which `backend/src/demoAnswers` compares with what the API
code returns. The trader is synthetic; the prices are real public Binance prices of January 2024.

| File | Screen |
|---|---|
| `home-1440`, `home-390` | Home: one real fill's place on a day of public prints (reduced motion, so the opening zoom is at its last view) |
| `demo-1440` | The demo page: three traders, each with its measured score and the earlier v1 grade |
| `account-1440` | Home of `demo-moderate` |
| `costs-1440` | Costs of `demo-moderate` |
| `orders-390` | Orders on a phone, sorted by cost |
| `receipt-1440` | The receipt of `ord-moderate-BTCUSDT-319184`, the costliest order: never filled, its cost is modelled |
| `flagged-1440` | Flagged orders, with the three rules as filters |
| `verify-1440` | The verify page before a file is chosen |

The share card and other pages of the earlier design are in `docs/design/v5/built/release/` (history).
