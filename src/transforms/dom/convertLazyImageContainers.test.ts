import { expect, it } from 'bun:test'
import { tidyContent } from '../../tidy.js'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { convertLazyImageContainers } from './convertLazyImageContainers.js'

describeForEachParser('convertLazyImageContainers', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [convertLazyImageContainers(context)])
  }

  it('should convert a media-less div carrying an image-shaped lazy src into an img', async () => {
    const value = '<div class="cesis_gallery_img" data-src="https://example.com/photo.jpg"></div>'
    const expected = '<img src="https://example.com/photo.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should convert a figure container the same way', async () => {
    const value = '<figure data-lazy-src="https://example.com/photo.png"></figure>'
    const expected = '<img src="https://example.com/photo.png">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should prepend the img to a div that holds content and keep that content', async () => {
    const value = html`
      <div data-src="https://example.com/bg.jpg">
        <p>Important text</p>
      </div>
    `
    const expected = html`
      <div data-src="https://example.com/bg.jpg">
        <img src="https://example.com/bg.jpg">
        <p>Important text</p>
      </div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the figcaption of a figure container', async () => {
    const value = html`
      <figure data-src="https://example.com/photo.jpg">
        <figcaption>Caption</figcaption>
      </figure>
    `
    const expected = html`
      <figure data-src="https://example.com/photo.jpg">
        <img src="https://example.com/photo.jpg">
        <figcaption>Caption</figcaption>
      </figure>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep bare text inside the container', async () => {
    const value = html`
      <div data-src="https://example.com/photo.jpg">
        Caption
      </div>
    `
    const expected = html`
      <div data-src="https://example.com/photo.jpg">
        <img src="https://example.com/photo.jpg">
        Caption
      </div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep a textless child element inside the container', async () => {
    const value = html`
      <div data-src="https://example.com/photo.jpg">
        <a href="https://example.com/photo-large.jpg"></a>
      </div>
    `
    const expected = html`
      <div data-src="https://example.com/photo.jpg">
        <img src="https://example.com/photo.jpg">
        <a href="https://example.com/photo-large.jpg"></a>
      </div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should replace a container that holds only whitespace', async () => {
    const value = '<div data-src="https://example.com/photo.jpg">\n  </div>'
    const expected = '<img src="https://example.com/photo.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep an image-shaped src with a query string', async () => {
    const value = '<div data-src="https://example.com/photo.jpg?w=600"></div>'
    const expected = '<img src="https://example.com/photo.jpg?w=600">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave a div that already wraps an image', async () => {
    const value = html`
      <div data-src="https://example.com/photo.jpg">
        <img src="https://example.com/real.jpg">
      </div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave a wrapper around a lazy video iframe', async () => {
    const value = html`
      <div data-src="https://example.com/x.jpg">
        <iframe src="about:blank"></iframe>
      </div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not convert a non-image lazy src like an AJAX content URL', async () => {
    const value = '<div data-src="https://example.com/load-more.html"></div>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not touch a div without a lazy attribute', async () => {
    const value = '<div class="text">Some text</div>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should ignore a flag-style value that is not an image URL', async () => {
    const value = '<div data-src="true"></div>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should be idempotent', async () => {
    const value = '<div data-src="https://example.com/photo.jpg"></div>'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })

  it('should be idempotent on a container that holds content', async () => {
    const value = html`
      <div data-src="https://example.com/photo.jpg">
        <p>Text</p>
      </div>
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})

describeForEachParser('convertLazyImageContainers through the pipeline', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, { parseHtmlFn: parseHtml, baseUrl: 'https://example.com/post' })
  }

  it('should turn a gallery container into an image', async () => {
    const value = '<div class="cesis_gallery_img" data-src="https://example.com/photo.jpg"></div>'
    const expected = '<img src="https://example.com/photo.jpg">'

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should leave a Yandex share row to the strip', async () => {
    const value = html`
      <p>Text</p>
      <div
        class="ya-share2"
        data-curtain=""
        data-shape="round"
        data-services="vkontakte,facebook,odnoklassniki,telegram,twitter,viber"
        data-image="https://example.com/images/logo.jpg"
      ></div>
    `
    const expected = '<p>Text</p>'

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should leave the share bar of the Total theme to the strip', async () => {
    const value = html`
      <p>Text</p>
      <div
        class="wpex-social-share style-flat position-horizontal"
        data-source="https%3A%2F%2Fexample.com%2F"
        data-url="https%3A%2F%2Fexample.com%2Fpost"
        data-image="https%3A%2F%2Fexample.com%2Fwp-content%2Fuploads%2Fphoto.jpg"
      ></div>
    `
    const expected = '<p>Text</p>'

    expect(await convert(value)).toEqualHtml(expected)
  })
})
