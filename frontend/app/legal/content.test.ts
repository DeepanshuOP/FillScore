import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Design v5 order, step 2: the legal pages use the product's word, "AI review", where they said "Agent Council" (three sentences).
// Only that name changed; what each sentence says (past execution, not advice; what is sent to the model providers) is unchanged.
const text = readFileSync(join(__dirname, 'content.ts'), 'utf8')

describe('legal copy', () => {
  it('no sentence says "Agent Council" or "Council"', () => {
    expect(text).not.toMatch(/Council/)
  })
  it('the three sentences say "AI review" and keep their meaning', () => {
    expect(text).toContain('anything written by the AI review are descriptions of past execution. They are not financial advice')
    expect(text).toContain('score them against market data, show you the results, and run the AI review on your behalf')
    expect(text).toContain('When you run the AI review, aggregate, de-identified execution statistics')
    expect(text.match(/AI review/g)).toHaveLength(3)
  })
})
