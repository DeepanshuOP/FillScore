/** Pure helpers of TextReveal. Scroll position in, how many words are ink out. No number reaches the screen from here. */

/** 0 while the block's top is still at or below 90% of the viewport height, 1 once it has risen a block height plus 40% of the viewport past that line. */
export function revealProgress(top: number, height: number, vh: number): number {
  const p = (0.9 * vh - top) / (height + 0.4 * vh)
  return Math.min(1, Math.max(0, p))
}

/** floor(progress x words), clamped to 0..words. */
export function litWords(progress: number, words: number): number {
  return Math.min(words, Math.max(0, Math.floor(progress * words + 1e-9)))
}
