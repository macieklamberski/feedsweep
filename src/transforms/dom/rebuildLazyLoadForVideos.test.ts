import { expect, it } from 'bun:test'
import { transformContent } from '../../index.js'
import { baseContext, describeForEachParser, html } from '../../tests.js'
import type { TransformContext } from '../../types.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { rebuildLazyLoadForVideos } from './rebuildLazyLoadForVideos.js'

describeForEachParser('rebuildLazyLoadForVideos', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [rebuildLazyLoadForVideos(context)])
  }

  it('should rebuild an iframe from a youtube facade', async () => {
    const value = html`
      <div class="container-lazyload preview-lazyload container-youtube">
        <a
          href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
          class="lazy-load-youtube preview-lazyload preview-youtube"
        >
          https://www.youtube.com/watch?v=dQw4w9WgXcQ
        </a>
      </div>
    `
    const expected = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should rebuild an iframe from a vimeo facade', async () => {
    const value = html`
      <div class="container-lazyload preview-lazyload container-vimeo">
        <a
          href="https://vimeo.com/76979871"
          class="lazy-load-vimeo preview-lazyload preview-vimeo"
        >
          https://vimeo.com/76979871
        </a>
      </div>
    `
    const expected = '<iframe src="https://player.vimeo.com/video/76979871"></iframe>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should preserve a vimeo unlisted hash', async () => {
    const value = html`
      <a
        href="https://vimeo.com/76979871?h=abc123def4"
        class="preview-lazyload preview-vimeo"
      ></a>
    `
    const expected = '<iframe src="https://player.vimeo.com/video/76979871?h=abc123def4"></iframe>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should prefer data-video-uri over href', async () => {
    const value = html`
      <a
        href="https://www.youtube.com/watch?v=ignored0000"
        class="preview-lazyload preview-youtube"
        data-video-uri="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
      ></a>
    `
    const expected = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should rebuild a vimeo facade whose data-video-uri is the api path', async () => {
    const value = html`
      <div class="container-lazyload container-vimeo js-lazyload--not-loaded">
        <a
          href="https://vimeo.com/859026332"
          id="859026332"
          class="lazy-load-vimeo preview-lazyload preview-vimeo"
          data-video-uri="/videos/859026332"
          data-video-title="Pagliacci | Hebelio"
        >https://vimeo.com/859026332</a>
      </div>
    `
    const expected = html`
      <iframe title="Pagliacci | Hebelio" src="https://player.vimeo.com/video/859026332"></iframe>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should resolve a relative data-video-uri through the configured resolveUrlFn', async () => {
    const context: TransformContext = {
      ...baseContext,
      resolveUrlFn: (url) => `https://www.youtube.com${url}`,
    }
    const value = html`
      <a
        class="preview-lazyload preview-youtube"
        data-video-uri="/embed/dQw4w9WgXcQ"
      ></a>
    `
    const expected = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should carry data-video-title into the iframe title', async () => {
    const value = html`
      <a
        href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        class="preview-lazyload preview-youtube"
        data-video-title="Never Gonna Give You Up"
      ></a>
    `
    const expected = html`
      <iframe
        title="Never Gonna Give You Up"
        src="https://www.youtube.com/embed/dQw4w9WgXcQ"
      ></iframe>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave the facade untouched when no id is recoverable', async () => {
    const value = html`
      <a
        href="https://example.com/not-a-video"
        class="preview-lazyload preview-youtube"
      ></a>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should rebuild a youtube facade whose href glues the query onto the id', async () => {
    const value = html`
      <a
        href="https://www.youtube.com/embed/dQw4w9WgXcQ&amp;t=30s"
        class="preview-lazyload preview-youtube"
      ></a>
    `
    const expected = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=30"></iframe>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should rebuild a vimeo facade whose href glues the hash onto the id', async () => {
    const value = html`
      <a
        href="https://vimeo.com/76979871&amp;h=abc123def4"
        class="preview-lazyload preview-vimeo"
      ></a>
    `
    const expected = '<iframe src="https://player.vimeo.com/video/76979871?h=abc123def4"></iframe>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave the facade untouched when its url does not parse', async () => {
    const value = html`
      <a
        href="https://[vimeo.com/76979871"
        class="preview-lazyload preview-vimeo"
      ></a>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should produce a youtube placeholder end to end', async () => {
    const value = html`
      <div class="container-lazyload preview-lazyload container-youtube">
        <a
          href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
          class="lazy-load-youtube preview-lazyload preview-youtube"
        >
          https://www.youtube.com/watch?v=dQw4w9WgXcQ
        </a>
      </div>
    `
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `
    const result = await transformContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.com',
    })

    expect(result).toEqualHtml(expected)
  })

  // Vimeo is the only platform whose resolver reads the carrier's `title` back, so this is the
  // one place the whole path from `data-video-title` to `data-embed-title` is observable.
  it('should carry data-video-title into the vimeo placeholder title end to end', async () => {
    const value = html`
      <div class="container-lazyload preview-lazyload container-vimeo">
        <a
          href="https://vimeo.com/76979871"
          class="lazy-load-vimeo preview-lazyload preview-vimeo"
          data-video-title="Glass Beach"
        >
          https://vimeo.com/76979871
        </a>
      </div>
    `
    const expected = html`
      <div
        data-embed-provider="vimeo"
        data-embed-id="76979871"
        data-embed-src="https://player.vimeo.com/video/76979871"
        data-embed-url="https://vimeo.com/76979871"
        data-embed-ratio="16/9"
        data-embed-title="Glass Beach"
      ></div>
    `
    const result = await transformContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.com',
    })

    expect(result).toEqualHtml(expected)
  })

  it('should be idempotent', async () => {
    const value = html`
      <div class="container-lazyload preview-lazyload container-youtube">
        <a
          href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
          class="lazy-load-youtube preview-lazyload preview-youtube"
        >
          https://www.youtube.com/watch?v=dQw4w9WgXcQ
        </a>
      </div>
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})
