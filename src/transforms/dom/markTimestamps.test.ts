import { describe, expect, it } from 'bun:test'
import { parseHtml } from '../../parsers/linkedom.js'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { markTimestamps, parseTimestampSeconds } from './markTimestamps.js'

describe('parseTimestampSeconds', () => {
  it('should parse MM:SS into seconds', () => {
    expect(parseTimestampSeconds('00:00')).toBe(0)
    expect(parseTimestampSeconds('01:21')).toBe(81)
    expect(parseTimestampSeconds('14:00')).toBe(840)
  })

  it('should parse HH:MM:SS into seconds', () => {
    expect(parseTimestampSeconds('1:14:30')).toBe(4470)
    expect(parseTimestampSeconds('01:00:00')).toBe(3600)
  })

  it('should allow minutes above 59 in the MM:SS form', () => {
    expect(parseTimestampSeconds('90:00')).toBe(5400)
  })

  it('should parse parts with leading zeros as decimal', () => {
    expect(parseTimestampSeconds('08:09')).toBe(489)
  })

  it('should reject seconds out of range', () => {
    expect(parseTimestampSeconds('12:99')).toBeUndefined()
    expect(parseTimestampSeconds('1:14:99')).toBeUndefined()
  })

  it('should reject minutes out of range in the HH:MM:SS form', () => {
    expect(parseTimestampSeconds('1:99:30')).toBeUndefined()
  })

  it('should reject non-numeric parts', () => {
    expect(parseTimestampSeconds('ab:cd')).toBeUndefined()
    expect(parseTimestampSeconds('1:2x:30')).toBeUndefined()
  })

  it('should reject the wrong number of parts', () => {
    expect(parseTimestampSeconds('12')).toBeUndefined()
    expect(parseTimestampSeconds('1:2:3:4')).toBeUndefined()
  })

  it('should reject empty parts', () => {
    expect(parseTimestampSeconds('')).toBeUndefined()
    expect(parseTimestampSeconds(':30')).toBeUndefined()
    expect(parseTimestampSeconds('1:')).toBeUndefined()
    expect(parseTimestampSeconds('1::2')).toBeUndefined()
  })
})

describeForEachParser('markTimestamps', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [markTimestamps(context)])
  }

  it('should wrap a line-leading MM:SS timestamp', async () => {
    const value = '<p>01:21 - Intro</p>'
    const expected = '<p><span data-timestamp="81">01:21</span> - Intro</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap a line-leading HH:MM:SS timestamp', async () => {
    const value = '<p>1:14:30 - Deep dive</p>'
    const expected = '<p><span data-timestamp="4470">1:14:30</span> - Deep dive</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should compute seconds from minutes and seconds', async () => {
    const value = '<p>14:00 - Chapter</p>'
    const expected = '<p><span data-timestamp="840">14:00</span> - Chapter</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap timestamps on br-split lines', async () => {
    const value = '<p>00:00 - A<br>01:21 - B</p>'
    const expected =
      '<p><span data-timestamp="0">00:00</span> - A<br><span data-timestamp="81">01:21</span> - B</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap timestamps on newline-split lines within one text node', async () => {
    const value = '<p>00:00 - A\n10:48 - B</p>'
    const expected =
      '<p><span data-timestamp="0">00:00</span> - A\n<span data-timestamp="648">10:48</span> - B</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should match a timestamp after leading whitespace', async () => {
    const value = '<p>  00:00 - Intro</p>'
    const expected = '<p>  <span data-timestamp="0">00:00</span> - Intro</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap a line-ending MM:SS timestamp', async () => {
    const value = '<p>Intro – 0:00</p>'
    const expected = '<p>Intro – <span data-timestamp="0">0:00</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap a line-ending HH:MM:SS timestamp', async () => {
    const value = '<p>Deep dive – 1:14:30</p>'
    const expected = '<p>Deep dive – <span data-timestamp="4470">1:14:30</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap line-ending timestamps on br-split lines', async () => {
    const value = '<p>Intro – 0:00<br>Outro – 2:48</p>'
    const expected =
      '<p>Intro – <span data-timestamp="0">0:00</span><br>Outro – <span data-timestamp="168">2:48</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap line-ending timestamps on newline-split lines within one text node', async () => {
    const value = '<p>Intro – 0:00\nOutro – 11:23</p>'
    const expected =
      '<p>Intro – <span data-timestamp="0">0:00</span>\nOutro – <span data-timestamp="683">11:23</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap a line-ending timestamp without a separator', async () => {
    const value = '<p>Final Thoughts 11:23</p>'
    const expected = '<p>Final Thoughts <span data-timestamp="683">11:23</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep trailing whitespace outside the span', async () => {
    const value = '<p>Intro – 0:00 \nOutro – 0:24</p>'
    const expected =
      '<p>Intro – <span data-timestamp="0">0:00</span> \nOutro – <span data-timestamp="24">0:24</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap both leading and trailing timestamps on one line', async () => {
    const value = '<p>0:00 - 2:48</p>'
    const expected =
      '<p><span data-timestamp="0">0:00</span> - <span data-timestamp="168">2:48</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should not wrap a timestamp in the middle of a line', async () => {
    const value = '<p>We met at 12:30 today</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not wrap a timestamp that follows an inline element mid-line', async () => {
    const value = '<p><b>noon</b> 12:30 sharp.</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not wrap a timestamp that precedes an inline element mid-line', async () => {
    const value = '<p>Read John 3:16<b>, it matters</b></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should wrap a line-ending timestamp after an inline element', async () => {
    const value = '<p><b>Intro</b> 0:00</p>'
    const expected = '<p><b>Intro</b> <span data-timestamp="0">0:00</span></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap timestamps inside inline elements on br-split lines', async () => {
    const value = '<p><b>0:00</b> Intro<br><b>1:00</b> Outro</p>'
    const expected =
      '<p><b><span data-timestamp="0">0:00</span></b> Intro<br><b><span data-timestamp="60">1:00</span></b> Outro</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap timestamps at the edges of list items', async () => {
    const value = html`
      <ul>
        <li><a href="#intro">Intro</a> 0:00</li>
        <li>1:21 <i>Outro</i></li>
      </ul>
    `
    const expected = html`
      <ul>
        <li><a href="#intro">Intro</a> <span data-timestamp="0">0:00</span></li>
        <li><span data-timestamp="81">1:21</span> <i>Outro</i></li>
      </ul>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap timestamps in table cells with no whitespace between them', async () => {
    const value =
      '<table><tbody><tr><td>Intro</td><td>0:00</td></tr><tr><td>Outro</td><td>1:00</td></tr></tbody></table>'
    const expected =
      '<table><tbody><tr><td>Intro</td><td><span data-timestamp="0">0:00</span></td></tr><tr><td>Outro</td><td><span data-timestamp="60">1:00</span></td></tr></tbody></table>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should not wrap an out-of-range seconds value', async () => {
    const value = '<p>12:99 - nope</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not wrap an out-of-range minutes value in HH:MM:SS', async () => {
    const value = '<p>1:99:30 - nope</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  const unwrappableTags: Array<string> = [
    'a',
    'pre',
    'code',
    'kbd',
    'samp',
    'var',
    'iframe',
    'noembed',
    'noframes',
    'noscript',
    'script',
    'textarea',
    'title',
    'xmp',
  ]

  it.each(unwrappableTags)('should not wrap a timestamp inside %s tag', async (tag) => {
    const value = `<${tag}>00:00 - Intro</${tag}>`

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not wrap a timestamp inside style tag', async () => {
    // Valid CSS (a comment) so jsdom's stylesheet parser stays quiet.
    const value = '<style>/*\n00:00 - Intro\n*/</style>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not modify content without timestamps', async () => {
    const value = '<p>No times here</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not double-wrap on a repeated run', async () => {
    const value = '<p>01:21 - Intro</p>'
    const expected = '<p><span data-timestamp="81">01:21</span> - Intro</p>'
    const result = await applyDomTransforms(parseHtml(value), [
      markTimestamps(baseContext),
      markTimestamps(baseContext),
    ])

    expect(result).toEqualHtml(expected)
  })

  it('should stay linear on a long whitespace run after a colon', async () => {
    const value = `<p>:${' '.repeat(80000)}</p>`

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should mark a timestamp after an inline element with a long run of spaces', async () => {
    const value = `<p><b>a${' '.repeat(200000)}b\n</b>1:00</p>`
    const expected = '<span data-timestamp="60">1:00</span></p>'

    expect(await transform(value)).toEndWith(expected)
  })

  it('should be idempotent', async () => {
    const value = '<p>01:21 - Intro</p>'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })

  it('should be idempotent for line-ending timestamps', async () => {
    const value = '<p>Intro – 0:00</p>'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})

// linkedom only: jsdom's serializer is itself superlinear in nesting depth, so it
// can't round-trip a document this deep regardless of the transform.
describe('markTimestamps with deep nesting', () => {
  it('should not overflow the stack on a deeply nested document', async () => {
    const value = `${'<div>'.repeat(20000)}01:23${'</div>'.repeat(20000)}`
    const result = await applyDomTransforms(parseHtml(value), [markTimestamps(baseContext)])

    expect(result).toContain('data-timestamp="83"')
  })
})
