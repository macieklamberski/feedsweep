import { describe, expect, it } from 'bun:test'
import { tidyContent } from '../../tidy.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { closeUnclosedPictures } from './closeUnclosedPictures.js'

describe('closeUnclosedPictures', () => {
  const transform = closeUnclosedPictures(baseContext)

  it('should close a picture after its image', () => {
    const value = '<picture><source srcset="a.webp" type="image/webp"><img src="a.jpg"><p>Text</p>'
    const expected =
      '<picture><source srcset="a.webp" type="image/webp"><img src="a.jpg"></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture with no image after its sources', () => {
    const value = '<picture><source srcset="a.webp"><p>Text</p><img src="b.jpg">'
    const expected = '<picture><source srcset="a.webp"></picture><p>Text</p><img src="b.jpg">'

    expect(transform(value)).toBe(expected)
  })

  it('should close an empty picture at once', () => {
    const value = '<picture><p>Text</p><img src="b.jpg">'
    const expected = '<picture></picture><p>Text</p><img src="b.jpg">'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture after the link around its image', () => {
    const value = '<picture><source srcset="a.webp"><a href="/a"><img src="a.jpg"></a><p>Text</p>'
    const expected =
      '<picture><source srcset="a.webp"><a href="/a"><img src="a.jpg"></a></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture after the span around its image', () => {
    const value = '<picture><source srcset="a.webp"><span><img src="a.jpg"></span><p>Text</p>'
    const expected =
      '<picture><source srcset="a.webp"><span><img src="a.jpg"></span></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture after the noscript copy that follows its image', () => {
    const value = '<picture><img data-src="a.jpg"><noscript><img src="a.jpg"></noscript><p>Text</p>'
    const expected =
      '<picture><img data-src="a.jpg"><noscript><img src="a.jpg"></noscript></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture after an image that follows its noscript copy', () => {
    const value = '<picture><noscript><img src="a.jpg"></noscript><img data-src="a.jpg"><p>Text</p>'
    const expected =
      '<picture><noscript><img src="a.jpg"></noscript><img data-src="a.jpg"></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture before a link that holds text', () => {
    const value = '<picture><source srcset="a.webp"><a href="/b"><img src="b.jpg"> Next</a>'
    const expected =
      '<picture><source srcset="a.webp"></picture><a href="/b"><img src="b.jpg"> Next</a>'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture before a text link', () => {
    const value = '<picture><source srcset="a.webp"><a href="/b">Next</a>'
    const expected = '<picture><source srcset="a.webp"></picture><a href="/b">Next</a>'

    expect(transform(value)).toBe(expected)
  })

  it('should close a picture before a second image', () => {
    const value = '<picture><img src="a.jpg"><img src="b.jpg">'
    const expected = '<picture><img src="a.jpg"></picture><img src="b.jpg">'

    expect(transform(value)).toBe(expected)
  })

  it('should read past line breaks, comments and closed sources', () => {
    const value =
      '<picture><br />\n<!-- <img src="old.jpg"> --><source srcset="a.webp"></source><br />\n<img src="a.jpg"><p>Text</p>'
    const expected =
      '<picture><br />\n<!-- <img src="old.jpg"> --><source srcset="a.webp"></source><br />\n<img src="a.jpg"></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should read past an angle bracket in a quoted value', () => {
    const value = '<PICTURE><IMG alt="a > b" src="a.jpg"><p>Text</p>'
    const expected = '<PICTURE><IMG alt="a > b" src="a.jpg"></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should close only the outer picture around a closed one', () => {
    const value = '<picture><img src="a.jpg"><p>Text</p><picture><img src="b.jpg"></picture>'
    const expected =
      '<picture><img src="a.jpg"></picture><p>Text</p><picture><img src="b.jpg"></picture>'

    expect(transform(value)).toBe(expected)
  })

  it('should close each of several unclosed pictures', () => {
    const value = '<picture><img src="a.jpg"><p>One</p><picture><img src="b.jpg"><p>Two</p>'
    const expected =
      '<picture><img src="a.jpg"></picture><p>One</p><picture><img src="b.jpg"></picture><p>Two</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should leave a picture inside a comment', () => {
    const value = '<!-- <picture> --><p>Text</p>'

    expect(transform(value)).toBe(value)
  })

  it('should leave a picture tag that never ends', () => {
    const value = '<p>Text</p><picture class="a'

    expect(transform(value)).toBe(value)
  })

  it('should close a picture before a comment that never ends', () => {
    const value = '<picture><img src="a.jpg"><!-- <p>Text</p>'
    const expected = '<picture><img src="a.jpg"></picture><!-- <p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should skip a picture inside a broken tag', () => {
    const value = '<picture><img src="a.jpg" <picture><p>Text</p>'
    const expected = '<picture><img src="a.jpg" <picture></picture><p>Text</p>'

    expect(transform(value)).toBe(expected)
  })

  const closedPictures = [
    '<picture><source srcset="a.webp"><img src="a.jpg"></picture><p>Text</p>',
    '<picture><noscript><img src="a.jpg"></noscript><img data-src="a.jpg"></picture>',
    '<picture><img src="a.jpg"><figcaption>Caption</figcaption></picture>',
    '<picture-frame><p>Text</p>',
    '</picture><picture><img src="a.jpg"></picture >',
  ]

  it.each(closedPictures)('should leave %s', (value) => {
    expect(transform(value)).toBe(value)
  })

  it('should be idempotent', () => {
    const value = '<picture><img src="a.jpg"><p>One</p><picture><img src="b.jpg"><p>Two</p>'
    const once = transform(value) as string
    const twice = transform(once)

    expect(twice).toBe(once)
  })
})

describeForEachParser('closeUnclosedPictures in the pipeline', (parseHtml) => {
  it('should give each picture its own image and keep the post', async () => {
    const value = html`
      <p>Intro</p>
      <picture>
        <source srcset="https://example.com/1.webp" type="image/webp">
        <img src="https://example.com/1.jpg">
        <h2>Heading</h2>
        <picture>
          <source srcset="https://example.com/2.webp" type="image/webp">
          <img src="https://example.com/2.jpg">
        </picture>
        <p>Text</p>
    `
    const expected = html`
      <p>Intro</p>
      <img src="https://example.com/1.webp" srcset="https://example.com/1.webp">
      <h2>Heading</h2>
      <img src="https://example.com/2.webp" srcset="https://example.com/2.webp">
      <p>Text</p>
    `

    expect(await tidyContent(value, { parseHtmlFn: parseHtml })).toEqualHtml(expected)
  })

  it('should keep the alignment and size of a picture off a later image', async () => {
    const value = html`
      <picture class="alignright" width="300" height="200">
        <source srcset="https://example.com/1.webp" type="image/webp">
        <p>Text</p>
        <img src="https://example.com/2.jpg">
    `
    const { body } = parseHtml(await tidyContent(value, { parseHtmlFn: parseHtml }))
    const later = body.querySelector('p ~ img')?.outerHTML
    const expected = '<img src="https://example.com/2.jpg">'

    expect(later).toBe(expected)
  })
})
