import { afterEach, describe, expect, it } from 'vitest'
import { redact, setHomeFolders } from '../src/shared/redact'
import fixture from '../src/shared/redaction-cases.json'

interface FixtureCase {
  name: string
  input: string
  expected: string
  forbidden: string[]
  homes?: string[]
}

describe('redaction fixture (shared with Finora)', () => {
  afterEach(() => setHomeFolders([]))

  it.each(fixture.cases as FixtureCase[])('$name', ({ input, expected, forbidden, homes }) => {
    setHomeFolders(homes ?? [])
    const out = redact(input)
    expect(out).toBe(expected)
    for (const text of forbidden) expect(out).not.toContain(text)
  })

  it('cuts a text to the given length after redacting it', () => {
    expect(redact('x'.repeat(500))).toHaveLength(300)
    expect(redact('x'.repeat(5000), 2048)).toHaveLength(2048)
    expect(redact(`${'x'.repeat(295)} NL91ABNA0417164300`)).not.toContain('NL91')
  })

  it('is not slowed down by a huge text', () => {
    const start = Date.now()
    redact('/a b c d e f/'.repeat(20000), 2048)
    expect(Date.now() - start).toBeLessThan(2000)
  })
})
