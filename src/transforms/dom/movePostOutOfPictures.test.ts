import { expect, it } from 'bun:test'
import { tidyContent } from '../../tidy.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { movePostOutOfPictures } from './movePostOutOfPictures.js'

describeForEachParser('movePostOutOfPictures', (parseHtml) => {
  const transform = (value: string) => {
    return applyDomTransforms(parseHtml(value), [movePostOutOfPictures(baseContext)])
  }

  it('should move the post out of each nested picture', async () => {
    const value =
      '<picture><source srcset="a.webp"><img src="a.jpg"><h2>One</h2><picture><img src="b.jpg"><p>Two</p>'
    const expected =
      '<picture><source srcset="a.webp"><img src="a.jpg"></picture><h2>One</h2><picture><img src="b.jpg"></picture><p>Two</p>'

    expect(await transform(value)).toBe(expected)
  })

  it('should move bare text out of a closed picture', async () => {
    const value = '<picture><img src="a.jpg">Credit</picture>'
    const expected = '<picture><img src="a.jpg"></picture>Credit'

    expect(await transform(value)).toBe(expected)
  })

  it('should move a link that holds text and an image', async () => {
    const value = '<picture><img src="a.jpg"><a href="/b"><img src="b.jpg"> Next</a></picture>'
    const expected = '<picture><img src="a.jpg"></picture><a href="/b"><img src="b.jpg"> Next</a>'

    expect(await transform(value)).toBe(expected)
  })

  it('should move a second image', async () => {
    const value = '<picture><img src="a.jpg"><a href="/b"><img src="b.jpg"></a></picture>'
    const expected = '<picture><img src="a.jpg"></picture><a href="/b"><img src="b.jpg"></a>'

    expect(await transform(value)).toBe(expected)
  })

  // A parser ignores a `</picture>` met while a paragraph is open.
  it('should move the post when the closing tag sits inside a paragraph', async () => {
    const value = '<div><picture><img src="a.jpg"><p>One</picture></p><p>Two</p></div>'
    const document = parseHtml(value)

    await applyDomTransforms(document, [movePostOutOfPictures(baseContext)])

    const picture = document.querySelector('picture')
    const expected = '<picture><img src="a.jpg"></picture>'

    expect(picture?.outerHTML).toBe(expected)
  })

  const ownImages = [
    '<source srcset="a.webp" type="image/webp"><img src="a.jpg">',
    '<img data-src="a.jpg"><noscript><img src="a.jpg">Photo</noscript>',
    '<noscript><img src="a.jpg"></noscript><img data-src="a.jpg">',
    '<source srcset="a.webp"><span><img src="a.jpg"></span>',
    '<source srcset="a.webp"><br><!-- Photo --><img src="a.jpg">',
    '<img src="a.jpg"><source srcset="a.webp">',
    '<amp-img src="a.jpg"></amp-img>',
    '<amp-img src="a.jpg"><div fallback="">Offline</div></amp-img>',
    '<script>load()</script><img src="a.jpg">',
  ]

  it.each(ownImages)('should keep %s in the picture', async (image) => {
    const value = `<picture>${image}</picture>`
    const unclosed = `<picture>${image}<p>Text</p>`
    const expected = `<picture>${image}</picture><p>Text</p>`

    expect(await transform(value)).toBe(value)
    expect(await transform(unclosed)).toBe(expected)
  })

  it('should leave a picture that holds no image before the post', async () => {
    const value = '<picture><p>Text</p><img src="a.jpg"></picture>'

    expect(await transform(value)).toBe(value)
  })

  it('should leave a picture whose image sits in a block after a source', async () => {
    const value = '<picture><source srcset="a.webp"><div><img src="a.jpg"></div></picture>'

    expect(await transform(value)).toBe(value)
  })

  it('should leave a list item the parser put in a picture', async () => {
    const document = parseHtml('<ul><li><picture><img src="a.jpg"></picture></li></ul>')
    const picture = document.querySelector('picture') as HTMLElement
    const item = document.createElement('li')

    item.textContent = 'Two'
    picture.append(item)

    await applyDomTransforms(document, [movePostOutOfPictures(baseContext)])

    expect(item.parentElement).toBe(picture)
  })

  it('should keep the post and the image of each picture through the pipeline', async () => {
    const value = html`
      <picture class="alignright" width="300" height="200">
        <source srcset="https://example.com/1.webp" type="image/webp">
        <img src="https://example.com/1.jpg">
        <h2>Heading</h2>
        <picture>
          <source srcset="https://example.com/2.webp" type="image/webp">
          <img src="https://example.com/2.jpg">
        </picture>
        <p>Text</p>
        <img src="https://example.com/3.jpg">
    `
    const expected = html`
      <img
        src="https://example.com/1.webp"
        srcset="https://example.com/1.webp"
        width="300"
        height="200"
        data-align="right"
      >
      <h2>Heading</h2>
      <img src="https://example.com/2.webp" srcset="https://example.com/2.webp">
      <p>Text</p>
      <img src="https://example.com/3.jpg">
    `

    expect(await tidyContent(value, { parseHtmlFn: parseHtml })).toEqualHtml(expected)
  })

  it('should be idempotent', async () => {
    const value = '<picture><img src="a.jpg"><p>One</p><picture><img src="b.jpg"><p>Two</p>'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toBe(once)
  })
})
