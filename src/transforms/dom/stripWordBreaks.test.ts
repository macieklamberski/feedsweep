import { describe, expect, it } from 'bun:test'
import { parseHtml } from '../../parsers/linkedom.js'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, queryElement } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { stripWordBreaks } from './stripWordBreaks.js'

describeForEachParser('stripWordBreaks', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [stripWordBreaks(context)])
  }

  describe('happy paths', () => {
    it('should remove a standalone wbr', async () => {
      const value = '<p>super<wbr>cali</p>'
      const expected = '<p>supercali</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should merge the text a wbr fragments so a url stays whole', async () => {
      const value = '<p>https://youtu.be/<wbr>HnLpU5vd5rI</p>'
      const expected = '<p>https://youtu.be/HnLpU5vd5rI</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should leave the url in a single text node', async () => {
      const document = parseHtml('<p>https://youtu.be/<wbr>HnLpU5vd5rI</p>')

      await applyDomTransforms(document, [stripWordBreaks(baseContext)])

      expect(queryElement(document, 'p').childNodes.length).toBe(1)
    })

    it('should remove several wbrs from one url', async () => {
      const value = '<p>https://youtu.be/<wbr>HnLpU5vd5rI?si=<wbr>abc</p>'
      const expected = '<p>https://youtu.be/HnLpU5vd5rI?si=abc</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('edge cases', () => {
    it('should leave content without a wbr untouched', async () => {
      const value = '<p>plain text</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should merge the text of nested elements that each hold a wbr', async () => {
      const value = '<p>one<wbr>two<b>three<wbr>four</b><wbr>five</p>'
      const document = parseHtml(value)
      const expected = ['onetwo', 'threefour', 'five']

      await applyDomTransforms(document, [stripWordBreaks(baseContext)])

      const paragraph = queryElement(document, 'p')
      const texts = [
        paragraph.firstChild,
        queryElement(document, 'b').firstChild,
        paragraph.lastChild,
      ]

      expect(texts.map((node) => node?.textContent)).toEqual(expected)
    })

    it('should remove every wbr of a long paragraph', async () => {
      const document = parseHtml(`<p>${'a<wbr>'.repeat(50000)}</p>`)
      const expected = 50000

      await applyDomTransforms(document, [stripWordBreaks(baseContext)])

      const text = queryElement(document, 'p').firstChild?.textContent

      expect(text).toHaveLength(expected)
    })

    it('should be idempotent', async () => {
      const value = '<p>https://youtu.be/<wbr>HnLpU5vd5rI</p>'
      const once = await transform(value)
      const twice = await transform(once)

      expect(twice).toEqualHtml(once)
    })
  })
})

// linkedom only: jsdom's parser is itself superlinear in nesting depth.
describe('stripWordBreaks with deep nesting', () => {
  it('should remove a wbr at every level', async () => {
    const document = parseHtml(`${'<b>a<wbr>'.repeat(20000)}${'</b>'.repeat(20000)}`)

    await applyDomTransforms(document, [stripWordBreaks(baseContext)])

    expect(document.querySelectorAll('wbr')).toHaveLength(0)
  })

  it('should merge the text of many elements inside one nested element', async () => {
    const elements = '<b>one<wbr>two</b>'.repeat(120000)
    const document = parseHtml(`${'<i>'.repeat(20000)}${elements}${'</i>'.repeat(20000)}`)

    await applyDomTransforms(document, [stripWordBreaks(baseContext)])

    expect(queryElement(document, 'b').firstChild?.textContent).toBe('onetwo')
  })
})
