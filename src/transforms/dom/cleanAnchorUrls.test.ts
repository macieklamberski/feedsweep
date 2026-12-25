import { expect, it } from 'bun:test'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { cleanAnchorUrls } from './cleanAnchorUrls.js'

const stripQueryFn = (url: string) => url.split('?')[0]

describeForEachParser('cleanAnchorUrls', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [cleanAnchorUrls(context)])
  }

  it('should rewrite hrefs with the provided cleanUrlFn', async () => {
    const value = '<a href="https://example.com/page?utm_source=feed">link</a>'
    const context = {
      ...baseContext,
      cleanUrlFn: stripQueryFn,
    }
    const expected = '<a href="https://example.com/page">link</a>'

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  const workingUrls = [
    'https://docs.google.com/document/d/e/2PACX-1vT/pub?embedded=true?widget=1', // Google Docs answers 400 without the stray `?`
    'https://example.org/a//b',
    'https://example.org/search?q=a%20&b=1',
    'https://example.org/uploads/report&version=2',
  ]

  it.each(workingUrls)('should hand the cleaner %s as written', async (url) => {
    const value = `<a href="${url}">link</a>`
    const context: TransformContext = { ...baseContext, cleanUrlFn: (cleaned) => cleaned }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should leave an empty href', async () => {
    const value = '<a href="">link</a>'
    const context: TransformContext = { ...baseContext, cleanUrlFn: stripQueryFn }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  const blankUrls = [' ', '\u0001']

  it.each(blankUrls)('should leave the blank href "%s"', async (url) => {
    const value = `<a href="${url}">link</a>`
    const context: TransformContext = { ...baseContext, cleanUrlFn: stripQueryFn }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should clean the other links a reader can follow', async () => {
    const value = html`
      <map><area href="https://example.com/area?utm_source=feed"></map>
      <blockquote cite="https://example.com/quote?utm_source=feed">Quote</blockquote>
    `
    const context: TransformContext = { ...baseContext, cleanUrlFn: stripQueryFn }
    const expected = html`
      <map><area href="https://example.com/area"></map>
      <blockquote cite="https://example.com/quote">Quote</blockquote>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  const citingTags = ['q', 'ins', 'del']

  it.each(citingTags)('should clean the cite of a <%s>', async (tag) => {
    const value = `<${tag} cite="https://example.com/source?utm_source=feed">Text</${tag}>`
    const context: TransformContext = { ...baseContext, cleanUrlFn: stripQueryFn }
    const expected = `<${tag} cite="https://example.com/source">Text</${tag}>`

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should leave form targets as published when the cleaner rejects them', async () => {
    const value = html`
      <form action="https://example.com/subscribe?utm_source=feed">
        <button formaction="https://example.com/button?utm_source=feed">Send</button>
      </form>
    `
    const context: TransformContext = { ...baseContext, cleanUrlFn: () => undefined }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  const blankAnswers = ['', ' ']

  it.each(blankAnswers)('should remove the href when the cleaner answers "%s"', async (answer) => {
    const value = '<a href="https://example.com/page">link</a>'
    const context: TransformContext = { ...baseContext, cleanUrlFn: () => answer }
    const expected = '<a>link</a>'

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  const publishedLinks = ['#note', 'mailto:x@example.com']

  it.each(publishedLinks)('should hand the cleaner %s as published', async (url) => {
    const value = `<a href="${url}">link</a>`
    const seen: Array<string> = []
    const context: TransformContext = {
      ...baseContext,
      baseUrl: 'https://example.com/post',
      cleanUrlFn: (cleaned) => {
        seen.push(cleaned)
        return cleaned
      },
    }

    await transform(value, context)

    expect(seen).toEqual([url])
  })

  it('should leave a broken href as written when there is no cleanUrlFn', async () => {
    const value = '<a href="https://example.bandcamp.com/album/title&source=gmail">link</a>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should clean every anchor in the document', async () => {
    const value = html`
      <a href="https://example.com/a?utm_source=feed">first</a>
      <a href="https://example.com/b?utm_medium=email">second</a>
    `
    const context = {
      ...baseContext,
      cleanUrlFn: stripQueryFn,
    }
    const expected = html`
      <a href="https://example.com/a">first</a>
      <a href="https://example.com/b">second</a>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should leave hrefs untouched when cleanUrlFn returns the same value', async () => {
    const value = '<a href="https://example.com/page">link</a>'
    const context = {
      ...baseContext,
      cleanUrlFn: stripQueryFn,
    }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should do nothing when cleanUrlFn is not provided', async () => {
    const value = '<a href="https://example.com/page?utm_source=feed">link</a>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should ignore anchors without hrefs', async () => {
    const value = '<a id="top">anchor</a>'
    const context = {
      ...baseContext,
      cleanUrlFn: stripQueryFn,
    }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it.todo('should surface errors when cleanUrlFn throws', () => {
    // cleanUrlFn throwing mid-document currently propagates out of the transform and rejects the
    // whole pipeline. Whether it should propagate or skip the offending anchor is an open design
    // question, so the contract is not pinned yet.
  })

  it('should be idempotent', async () => {
    const value = '<a href="https://example.com/page?utm_source=feed">link</a>'
    const context = {
      ...baseContext,
      cleanUrlFn: stripQueryFn,
    }
    const once = await transform(value, context)
    const twice = await transform(once, context)

    expect(twice).toEqualHtml(once)
  })
})
