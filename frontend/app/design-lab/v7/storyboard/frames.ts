import manifest from '../tiles/manifest.json'

/**
 * Gate 1 storyboard: the 8 frames of the slice, in scroll order. The images are monochrome (ml-service/design_v7/storyboard.py, built
 * from the Gate 0 frames). `scroll` is the plan for the pinned section as a share of its scroll length; it says where the camera moves
 * and where it holds (a dwell plateau), so the visitor can always scroll on or stop. The shares are the plan, not measurements.
 * `values` are strings the manifest already holds (made offline by the measurement code); this page only prints them.
 */
const T = manifest.figures.text
const H = T.horizons

export type Frame = {
  file: string
  act: string
  title: string
  scroll: string
  moves: string
  holds: string
  values: string[]
}

export const FRAMES: Frame[] = [
  {
    file: 'sb-1-day.png', act: 'Act 1', title: 'The day',
    scroll: '0 to 8 percent: holds. The page opens here and nothing needs a scroll to be understood.',
    moves: 'Nothing. The headline, the field and the cue "Scroll to zoom from one day to one fill" are the whole frame.',
    holds: 'The day, the headline, the provenance line, the ruler with "Open the app" at its right end.',
    values: [manifest.provenance, `fill at ${T.fillTime} UTC, ${T.avgPrice} USDT`],
  },
  {
    file: 'sb-2-hour.png', act: 'Act 2', title: 'One hour',
    scroll: '8 to 18 percent: the camera moves from 24 h to 1 h. 18 to 24 percent: holds on the hour.',
    moves: 'The time window narrows around the fill and the price axis rescales to the hour. The heat field cross-fades from the day tile to the hour tile.',
    holds: 'The fill, kept at the same place on screen; the ruler, now at 1h.',
    values: [`fill at ${T.fillTime} UTC`],
  },
  {
    file: 'sb-3-minute.png', act: 'Act 2', title: 'One minute',
    scroll: '24 to 34 percent: the camera moves from 1 h to 1 min. 34 to 40 percent: holds on the minute.',
    moves: 'The heat field resolves into single prints at their true time and price. The price axis rescales again.',
    holds: 'Every print where it was. Axis changes move the window, never a print.',
    values: [`fill at ${T.fillTime} UTC`],
  },
  {
    file: 'sb-4-second.png', act: 'Act 3', title: 'The second before the fill',
    scroll: '40 to 52 percent: the camera moves from 1 min through 10 s to 1 s. 52 to 66 percent: holds while the five marks draw in.',
    moves: 'The last buyer-initiated print and the last seller-initiated print are ringed, the mid appears as a dashed line, then the caliper from the mid to the fill.',
    holds: 'The prints, the fill and the bracket. The effective cost is read, not animated: no count-up.',
    values: [`last buyer-initiated print ${T.ask} at ${T.askTime}`, `last seller-initiated print ${T.bid} at ${T.bidTime}`, `mid ${T.mid}`,
      `fill ${T.avgPrice} at ${T.fillTime}`, `effective cost ${T.effective.bps} bps, ${T.effective.usd4}`],
  },
  {
    file: 'sb-5-split-1min.png', act: 'Act 4', title: 'One minute after',
    scroll: '66 to 78 percent: time runs forward through +1 s and +15 s to +60 s; holds at +60 s.',
    moves: 'The view changes from price to a signed axis in bps. The later mid appears as a split point; two arrows show mid to later mid and later mid to fill.',
    holds: 'The effective cost bracket keeps its length. The split point sits outside it, because the two parts have opposite signs.',
    values: [`effective ${T.effective.bps} = realized ${H['60'].realizedBps} + impact ${H['60'].impactBps} bps`,
      `${T.effective.usd4} = ${H['60'].realizedUsd4} + ${H['60'].impactUsd4}`, `later mid ${H['60'].laterMid} at ${H['60'].at}`],
  },
  {
    file: 'sb-6-split-5min.png', act: 'Act 4', title: 'Five minutes after',
    scroll: '78 to 90 percent: time runs on to +5 min; holds at +5 min.',
    moves: 'The split point travels to the +5 min later mid. The two arrows change length. The earlier horizons stay as open dots.',
    holds: 'The effective cost. effective = realized + impact is on screen as lengths and as text.',
    values: [`effective ${T.effective.bps} = realized ${H['300'].realizedBps} + impact ${H['300'].impactBps} bps`,
      `${T.effective.usd4} = ${H['300'].realizedUsd4} + ${H['300'].impactUsd4}`, `later mid ${H['300'].laterMid} at ${H['300'].at}`],
  },
  {
    file: 'sb-7-reverse-zoom.png', act: 'Reverse zoom', title: 'Out past the day, to the month',
    scroll: '90 to 96 percent: the camera reverses past 24 h.',
    moves: 'The day shrinks toward its own bar of the account\'s cost-by-day chart. The month fades in around it. This is a drawn transition frame; the real one is one continuous move.',
    holds: 'The time axis: the day stays on the same axis as the month.',
    values: [`${manifest.provenance}`],
  },
  {
    file: 'sb-8-handoff.png', act: 'Handoff', title: 'The day is one bar of the month',
    scroll: '96 to 100 percent: holds. The visitor can stop or scroll on.',
    moves: 'Nothing. The slice ends on the account\'s own cost chart; the way into the product is the link boxed here, at the right end of the ruler.',
    holds: 'The month, the day\'s bar in the accent, "Open the app". The link was on every frame.',
    values: ['the month values are the product\'s cost-by-day figures for the demo account, copied offline'],
  },
]
