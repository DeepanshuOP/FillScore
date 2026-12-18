/**
 * Decoders for the v7 tiles. Formats are documented in `ml-service/design_v7/density.py` and `prints.py` (little endian).
 * Nothing here computes a figure: it turns bytes into arrays of served integers.
 */

export type Density = {
  ti: Int32Array
  pi: Int32Array
  buyN: Int32Array
  sellN: Int32Array
  buyVol: Float64Array
  sellVol: Float64Array
}

export type Prints = {
  ts: Float64Array // milliseconds since the epoch
  ticks: Float64Array // price in ticks of 0.01 USD
  buy: Uint8Array // 1 = buyer-initiated, 0 = seller-initiated
  bucket: Uint8Array // power-of-two size bucket, in units of 1e-5 BTC
}

function column(view: DataView, offset: number, count: number, width: number, signed = false): number[] {
  const out = new Array<number>(count)
  for (let i = 0; i < count; i++) {
    const at = offset + i * width
    out[i] = width === 1 ? (signed ? view.getInt8(at) : view.getUint8(at))
      : width === 2 ? (signed ? view.getInt16(at, true) : view.getUint16(at, true))
        : (signed ? view.getInt32(at, true) : view.getUint32(at, true))
  }
  return out
}

export function decodeDensity(buf: ArrayBuffer): Density {
  const view = new DataView(buf)
  const n = view.getUint32(0, true)
  const widths = [0, 1, 2, 3, 4, 5].map((i) => view.getUint8(4 + i))
  let pos = 10
  const cols: number[][] = []
  for (const w of widths) {
    if (w !== 1 && w !== 2 && w !== 4) throw new Error('a density tile column has a bad width')
    cols.push(column(view, pos, n, w))
    pos += n * w
  }
  if (pos !== buf.byteLength) throw new Error('trailing bytes in a density tile')
  const ti = new Int32Array(n)
  let acc = 0
  for (let i = 0; i < n; i++) { acc += cols[0][i]; ti[i] = acc }
  return { ti, pi: Int32Array.from(cols[1]), buyN: Int32Array.from(cols[2]), sellN: Int32Array.from(cols[3]), buyVol: Float64Array.from(cols[4]), sellVol: Float64Array.from(cols[5]) }
}

export function decodePrints(buf: ArrayBuffer, t0Ms: number, refTicks: number): Prints {
  const view = new DataView(buf)
  const n = view.getUint32(0, true)
  const tw = view.getUint8(4)
  const pw = view.getUint8(5)
  if ((tw !== 1 && tw !== 2 && tw !== 4) || (pw !== 1 && pw !== 2 && pw !== 4)) throw new Error('a print tile column has a bad width')
  let pos = 6
  const step = column(view, pos, n, tw); pos += n * tw
  const rel = column(view, pos, n, pw, true); pos += n * pw
  const flags = column(view, pos, n, 1); pos += n
  if (pos !== buf.byteLength) throw new Error('trailing bytes in a print tile')
  const ts = new Float64Array(n)
  const ticks = new Float64Array(n)
  const buy = new Uint8Array(n)
  const bucket = new Uint8Array(n)
  let t = t0Ms
  for (let i = 0; i < n; i++) {
    t += step[i]
    ts[i] = t
    ticks[i] = refTicks + rel[i]
    buy[i] = flags[i] & 1
    bucket[i] = flags[i] >> 1
  }
  return { ts, ticks, buy, bucket }
}
