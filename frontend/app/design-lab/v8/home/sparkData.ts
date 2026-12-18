import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePrints } from '../../../ui/v8/inspector/decode'
import { sparkMarker, sparkPoints, type InspectorManifest } from '../../../ui/v8/inspector/inspectorModel'

/** Server only: the minute around the fill, from the committed 1-minute print tile, as a small line with the fill's place on it. */
export function loadSpark(m: InspectorManifest, w = 120, h = 40) {
  const meta = m.tiles.prints1min
  const b = readFileSync(join(process.cwd(), 'app/design-lab/v7/tiles', meta.file))
  const p = decodePrints(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, meta.t0Ms!, meta.refTicks!)
  return {
    w, h,
    points: sparkPoints(p.ts, p.ticks, w, h, 72),
    marker: sparkMarker(p.ts, p.ticks, w, h, m.figures.tsMs),
  }
}
