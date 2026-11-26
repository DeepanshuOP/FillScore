# Geist Sans, Latin subset (design v5, LCP work of 2026-11-26)

`frontend/app/fonts/geist-sans-latin.woff2` is the variable file of the `geist` 1.9.2 release (SIL OFL 1.1, `GEIST-OFL.txt`) cut to the characters
the app prints, with the `wght` axis and all layout features kept. It replaces `geist-sans-variable.woff2` (69.5 kB); the new file is 35.8 kB.
The font declares no Reserved Font Name; the OFL allows a subset.

Characters (329): U+0020-007E, U+00A0-017F (Basic Latin, Latin-1, Latin Extended-A), U+2007, 2009, 202F (spaces), 2013, 2014, 2018, 2019, 201C, 201D,
2022, 2026, 2032, 2033, 20AC (punctuation, euro), 2190-2193 (arrows), 2212 (minus), 2248, 2264, 2265, 25B2, 25BC, 25CF, 2713, 2715, 22EF, 2318, 2500.
A character the font lacks, or any other script, falls back to the system sans (`fallback: ui-sans-serif, system-ui`).

Recipe (fontTools 4.61.1 with brotli, `python3 -I`):

```python
from fontTools import subset
from fontTools.ttLib import TTFont
o = subset.Options(); o.layout_features = ['*']; o.notdef_outline = True; o.name_IDs = ['*']
f = TTFont('geist-sans-variable.woff2'); s = subset.Subsetter(o); s.populate(unicodes=UNICODES); s.subset(f)
f.flavor = 'woff2'; f.save('geist-sans-latin.woff2')
```

Why: every declared font file is preloaded by every page; on the Lighthouse simulated slow 4G the bytes requested before the largest text paints decide LCP
(observed LCP 232 ms, simulated 4.0 s on `/demo`). Cabinet Grotesk 400 and 500 (51 kB) were declared and never loaded by any of 18 pages; they are removed too.
