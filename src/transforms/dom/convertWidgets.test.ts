import { describe, expect, it } from 'bun:test'
import { defaultWidgetResolvers } from '../../defaults.js'
import { soundcloudEmbedResolver } from '../../embeds/soundcloud.js'
import { vimeoIframeEmbedResolver } from '../../embeds/vimeo.js'
import { youtubeIframeEmbedResolver } from '../../embeds/youtube.js'
import { tumblrMediaResolver } from '../../media/tumblr.js'
import { baseContext, describeForEachParser, html } from '../../tests.js'
import type { TransformContext, WidgetResolver } from '../../types.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { convertWidgets } from './convertWidgets.js'

const stubResolver: WidgetResolver = {
  step: 'block',
  kind: 'embed',
  selector: 'iframe[src*="example.com"]',
  extract: (element) => ({
    provider: 'example',
    src: element.getAttribute('src') ?? '',
  }),
}

const withResolvers: TransformContext = {
  ...baseContext,
  widgetResolvers: [youtubeIframeEmbedResolver, stubResolver],
}

const withNoResolvers: TransformContext = {
  ...baseContext,
  widgetResolvers: [],
}

describeForEachParser('convertWidgets', (parseHtml) => {
  const transform = (value: string, context: TransformContext = withResolvers) => {
    return applyDomTransforms(parseHtml(value), [convertWidgets(context)])
  }

  it('should replace iframe with rich-metadata placeholder when handler returns metadata', async () => {
    const value = html`
      <p>Text</p>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
    `
    const expected = html`
      <p>Text</p>
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should prefer a carried data-thumbnail over the resolver thumbnail', async () => {
    const value = html`
      <iframe
        src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ></iframe>
    `
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should state the platform size over the box a resolved iframe declares', async () => {
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: defaultWidgetResolvers,
    }
    const value = html`
      <iframe
        src="https://player.vimeo.com/video/76979871"
        width="640"
        height="360"
      ></iframe>
    `
    const expected = html`
      <div
        data-embed-provider="vimeo"
        data-embed-id="76979871"
        data-embed-src="https://player.vimeo.com/video/76979871"
        data-embed-url="https://vimeo.com/76979871"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  it('should recover aspect from a responsive wrapper when the iframe is unsized', async () => {
    const value = html`
      <div style="padding-bottom:56.25%">
        <iframe src="https://example.com/embed/xyz"></iframe>
      </div>
    `
    const expected = html`
      <div style="padding-bottom:56.25%">
        <div
          data-embed-src="https://example.com/embed/xyz"
          data-embed-ratio="100/56.25"
        ></div>
      </div>
    `
    const result = await transform(value, withNoResolvers)

    expect(result).toEqualHtml(expected)
  })

  it('should recover aspect from a wp-embed-aspect class on an ancestor', async () => {
    const value = html`
      <figure class="wp-block-embed wp-embed-aspect-16-9">
        <div class="wp-block-embed__wrapper">
          <iframe src="https://example.com/embed/xyz"></iframe>
        </div>
      </figure>
    `
    const result = await transform(value, withNoResolvers)

    const expected = html`
      <figure class="wp-block-embed wp-embed-aspect-16-9">
        <div class="wp-block-embed__wrapper">
          <div
            data-embed-src="https://example.com/embed/xyz"
            data-embed-ratio="16/9"
          ></div>
        </div>
      </figure>
    `

    expect(result).toEqualHtml(expected)
  })

  it('should not recover aspect from out-of-range wrapper values', async () => {
    const value = html`
      <figure class="wp-embed-aspect-0-0">
        <div style="padding-bottom:0%">
          <iframe src="https://example.com/embed/xyz"></iframe>
        </div>
      </figure>
    `
    const expected = html`
      <figure class="wp-embed-aspect-0-0">
        <div style="padding-bottom:0%">
          <div data-embed-src="https://example.com/embed/xyz"></div>
        </div>
      </figure>
    `
    const result = await transform(value, withNoResolvers)

    expect(result).toEqualHtml(expected)
  })

  it('should carry the per-embed params onto the placeholder', async () => {
    const paramsResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="example.com"]',
      extract: (element) => ({
        provider: 'example',
        src: element.getAttribute('src') ?? '',
        params: { l: 'german' },
      }),
    }
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [paramsResolver],
    }
    const value = '<iframe src="https://example.com/player/xyz"></iframe>'
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://example.com/player/xyz"
        data-embed-params="l=german"
      ></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  describe('cite results', () => {
    const citeResolver: WidgetResolver = {
      step: 'block',
      kind: 'cite',
      selector: 'iframe.card',
      extract: (element) => ({
        provider: 'card',
        url: element.getAttribute('data-url') ?? '',
        title: element.getAttribute('title') ?? '',
      }),
    }

    it('should replace a card a cite resolver claims with a cite placeholder', async () => {
      const context: TransformContext = { ...baseContext, widgetResolvers: [citeResolver] }
      const value = html`
        <iframe
          class="card"
          src="https://example.org/card"
          data-url="https://example.org/post"
          title="Post"
        ></iframe>
      `
      const expected = html`
        <div
          data-cite-provider="card"
          data-cite-url="https://example.org/post"
          data-cite-title="Post"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should give an element to the first resolver in the list that claims it', async () => {
      const context: TransformContext = {
        ...baseContext,
        widgetResolvers: [citeResolver, stubResolver],
      }
      const value = html`
        <iframe
          class="card"
          src="https://example.com/card"
          data-url="https://example.org/post"
          title="Post"
        ></iframe>
      `
      const expected = html`
        <div
          data-cite-provider="card"
          data-cite-url="https://example.org/post"
          data-cite-title="Post"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should write the form the result names, whatever kind the resolver is', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'embed',
        selector: 'div[data-card]',
        extract: () => ({ provider: 'card', url: 'https://example.org/post', title: 'Post' }),
      }
      const context: TransformContext = { ...baseContext, widgetResolvers: [resolver] }
      const value = '<div data-card></div>'
      const expected = html`
        <div
          data-cite-provider="card"
          data-cite-url="https://example.org/post"
          data-cite-title="Post"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should write a result naming a src as an embed, even with a url and a title', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'cite',
        selector: 'div[data-card]',
        extract: () => ({
          provider: 'card',
          src: 'https://example.org/player',
          url: 'https://example.org/post',
          title: 'Post',
        }),
      }
      const context: TransformContext = { ...baseContext, widgetResolvers: [resolver] }
      const value = '<div data-card></div>'
      const expected = html`
        <div
          data-embed-provider="card"
          data-embed-src="https://example.org/player"
          data-embed-url="https://example.org/post"
          data-embed-title="Post"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should write a result naming an id as an embed, even with a url and a title', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'cite',
        selector: 'div[data-card]',
        extract: () => ({
          provider: 'card',
          id: 'abc123',
          url: 'https://example.org/post',
          title: 'Post',
        }),
      }
      const context: TransformContext = { ...baseContext, widgetResolvers: [resolver] }
      const value = '<div data-card></div>'
      const expected = html`
        <div
          data-embed-provider="card"
          data-embed-id="abc123"
          data-embed-url="https://example.org/post"
          data-embed-title="Post"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should leave a carrier whose result names a url and no title', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'cite',
        selector: 'div[data-card]',
        extract: () => ({ provider: 'card', url: 'https://example.org/post' }),
      }
      const context: TransformContext = { ...baseContext, widgetResolvers: [resolver] }
      const value = '<div data-card></div>'

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should leave a carrier whose result names a title and no url', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'cite',
        selector: 'div[data-card]',
        extract: () => ({ provider: 'card', title: 'Post' }),
      }
      const context: TransformContext = { ...baseContext, widgetResolvers: [resolver] }
      const value = '<div data-card></div>'

      expect(await transform(value, context)).toEqualHtml(value)
    })
  })

  describe('a result with no usable src', () => {
    const contextFor = (resolver: WidgetResolver): TransformContext => {
      return { ...baseContext, widgetResolvers: [resolver] }
    }

    it('should name an embed that only enrichment can play by its provider and id', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'embed',
        selector: 'div[data-live]',
        extract: (element) => ({
          provider: 'example',
          id: element.getAttribute('data-live') ?? '',
        }),
      }
      const value = '<div data-live="abc123"></div>'
      const expected = '<div data-embed-provider="example" data-embed-id="abc123"></div>'

      expect(await transform(value, contextFor(resolver))).toEqualHtml(expected)
    })

    it('should leave a carrier whose embed names neither a src nor an id', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'embed',
        selector: 'div[data-live]',
        extract: () => ({ provider: 'example' }),
      }
      const value = '<div data-live="abc123"></div>'

      expect(await transform(value, contextFor(resolver))).toEqualHtml(value)
    })

    it('should leave a carrier whose embed src resolves to nothing', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'embed',
        selector: 'div[data-live]',
        extract: () => ({ provider: 'example', id: 'abc123', src: 'about:blank' }),
      }
      const value = '<div data-live="abc123"></div>'

      expect(await transform(value, contextFor(resolver))).toEqualHtml(value)
    })

    it('should leave a carrier whose media src resolves to nothing', async () => {
      const resolver: WidgetResolver = {
        step: 'block',
        kind: 'media',
        selector: 'div[data-live]',
        extract: () => ({ tag: 'audio', src: 'about:blank' }),
      }
      const value = '<div data-live="abc123"></div>'

      expect(await transform(value, contextFor(resolver))).toEqualHtml(value)
    })
  })

  it('should fall back to resolver metadata dimensions when the iframe has none', async () => {
    const sizedResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="example.com"]',
      extract: (element) => ({
        provider: 'example',
        src: element.getAttribute('src') ?? '',
        width: 480,
        height: 270,
      }),
    }
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [sizedResolver],
    }
    const value = '<iframe src="https://example.com/player/xyz"></iframe>'
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://example.com/player/xyz"
        data-embed-width="480"
        data-embed-height="270"
      ></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  it('should support a resolver with a promise-returning extract', async () => {
    const asyncResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="example.com"]',
      extract: (element) => {
        return Promise.resolve({
          provider: 'async',
          src: element.getAttribute('src') ?? '',
        })
      },
    }
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [asyncResolver],
    }
    const value = '<iframe src="https://example.com/player/xyz"></iframe>'
    const expected = html`
      <div
        data-embed-provider="async"
        data-embed-src="https://example.com/player/xyz"
      ></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  it('should replace multiple embeds in same content', async () => {
    const value = html`
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
      <iframe src="https://example.com/player/xyz"></iframe>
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
      <div
        data-embed-provider="example"
        data-embed-src="https://example.com/player/xyz"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should preserve surrounding content when replacing media', async () => {
    const value = html`
      <p>Before</p>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
      <p>After</p>
    `
    const expected = html`
      <p>Before</p>
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
      <p>After</p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should emit data-embed-title, description, author, avatar and duration when handler returns them', async () => {
    const customResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="example.com"]',
      extract: (element) => ({
        provider: 'example',
        src: element.getAttribute('src') ?? '',
        title: 'Sample title',
        description: 'Sample description',
        author: '@user',
        avatar: 'https://example.com/avatar.jpg',
        duration: 125,
      }),
    }
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [customResolver],
    }
    const value = '<iframe src="https://example.com/player/xyz"></iframe>'
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://example.com/player/xyz"
        data-embed-title="Sample title"
        data-embed-description="Sample description"
        data-embed-author="@user"
        data-embed-avatar="https://example.com/avatar.jpg"
        data-embed-duration="125"
      ></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  // URL safety is neutralizeUnsafeUrls' job (see its tests); this transform only
  // emits the placeholder, so an unsafe avatar passes through here unchanged.
  it('should pass an unsafe avatar url through unchanged', async () => {
    const customResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="example.com"]',
      extract: (element) => ({
        provider: 'example',
        src: element.getAttribute('src') ?? '',
        avatar: 'javascript:alert(1)',
      }),
    }
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [customResolver],
    }
    const value = '<iframe src="https://example.com/player/xyz"></iframe>'
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://example.com/player/xyz"
        data-embed-avatar="javascript:alert(1)"
      ></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  it('should wrap an unknown iframe as an empty generic placeholder with no provider', async () => {
    const value = '<iframe src="https://unknown-site.com/123"></iframe>'
    const expected = html`
      <div data-embed-src="https://unknown-site.com/123"></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should fold an ampersand the feed escaped three times in an unknown iframe', async () => {
    const value = '<iframe src="https://unknown-site.com/embed?a=1&amp;amp;amp;b=2"></iframe>'
    const expected = html`
      <div data-embed-src="https://unknown-site.com/embed?a=1&amp;b=2"></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should preserve dimensions when wrapping unknown iframe', async () => {
    const value = html`
      <iframe
        src="https://unknown-site.com/123"
        width="640"
        height="360"
      ></iframe>
    `
    const expected = html`
      <div
        data-embed-src="https://unknown-site.com/123"
        data-embed-width="640"
        data-embed-height="360"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should take the height an inline style states over the attribute pair', async () => {
    const value = html`
      <iframe
        style="width: 100%; height: 600px;"
        src="https://www.jigsawplanet.com/?rc=play&amp;pid=0fc6efcb5156&amp;view=iframe"
        width="300"
        height="150"
        frameborder="0"
        allowfullscreen="allowfullscreen"
      ></iframe>
    `
    const expected = html`
      <div
        data-embed-src="https://www.jigsawplanet.com/?rc=play&amp;pid=0fc6efcb5156&amp;view=iframe"
        data-embed-height="600"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  // The rule is the carrier tier's, not a platform's: an unknown iframe gets it too. No player is
  // nine pixels tall, so a pair this small is the shape it spells however it is spelled.
  it('should wrap an unknown iframe stating a small pair as a ratio', async () => {
    const value = html`
      <iframe
        src="https://unknown-site.com/123"
        style="width: 16; height: 9;"
      ></iframe>
    `
    const expected = html`
      <div
        data-embed-src="https://unknown-site.com/123"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  // Above the ceiling the same spelling is a real box, or a forgotten unit on one.
  it('should wrap an unknown iframe stating a large pair as pixels', async () => {
    const value = html`
      <iframe
        src="https://unknown-site.com/123"
        style="width: 540; height: 300;"
      ></iframe>
    `
    const expected = html`
      <div
        data-embed-src="https://unknown-site.com/123"
        data-embed-width="540"
        data-embed-height="300"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should wrap every generic iframe when several are adjacent', async () => {
    const value = html`
      <iframe src="https://a-site.com/1"></iframe>
      <iframe src="https://b-site.com/2"></iframe>
      <iframe src="https://c-site.com/3"></iframe>
    `
    const expected = html`
      <div data-embed-src="https://a-site.com/1"></div>
      <div data-embed-src="https://b-site.com/2"></div>
      <div data-embed-src="https://c-site.com/3"></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should skip iframe without src attribute', async () => {
    const value = '<iframe></iframe>'
    expect(await transform(value)).toEqualHtml(value)
  })

  it('should still wrap unknown iframes when widgetResolvers is empty', async () => {
    const value = '<iframe src="https://unknown-site.com/123"></iframe>'
    const expected = html`
      <div data-embed-src="https://unknown-site.com/123"></div>
    `
    const result = await transform(value, withNoResolvers)

    expect(result).toEqualHtml(expected)
  })

  it('should leave video elements untouched', async () => {
    const value = '<video src="https://example.com/clip.mp4"></video>'
    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave audio elements untouched', async () => {
    const value = '<audio src="https://example.com/episode.mp3"></audio>'
    expect(await transform(value)).toEqualHtml(value)
  })

  it('should skip iframe with malformed src url', async () => {
    const value = '<iframe src="not-a-valid-url"></iframe>'
    expect(await transform(value)).toEqualHtml(value)
  })

  it('should skip iframe with non-http(s) src', async () => {
    const value = '<iframe src="javascript:alert(1)"></iframe>'
    expect(await transform(value)).toEqualHtml(value)
  })

  it('should fall through to next handler when first returns undefined', async () => {
    const value = '<iframe src="https://example.com/player/xyz"></iframe>'
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://example.com/player/xyz"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should resolve YouTube via defaultWidgetResolvers export', async () => {
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: defaultWidgetResolvers,
    }
    const value = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'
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

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  it('should skip resolver-claimed iframe when metadata.src is unsafe', async () => {
    const unsafeResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src]',
      extract: () => ({
        provider: 'evil',
        src: 'javascript:alert(1)',
      }),
    }
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [unsafeResolver],
    }
    const value = '<iframe src="https://example.com/x"></iframe>'
    const expected = html`
      <div data-embed-src="https://example.com/x"></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  // The case the drop exists for, and the only one nothing else in the pipeline covers.
  // neutralizeUnsafeUrls judges schemes, so a bare path passes it untouched and the placeholder
  // ends up naming a page on the reader's own origin. What the resolver read about the embed
  // itself is not in question, so the placeholder is still built, just without the url.
  it('should drop a resolver url that resolves to nothing and keep the rest of the embed', async () => {
    const pathResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src]',
      extract: () => ({
        provider: 'example',
        src: 'https://example.com/x',
        url: '/watch/123',
      }),
    }
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [pathResolver],
    }
    const value = '<iframe src="https://example.com/x"></iframe>'
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://example.com/x"
      ></div>
    `

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  it('should keep a frame whose resolveUrlFn answers a non-http(s) scheme', async () => {
    const customContext: TransformContext = {
      ...baseContext,
      widgetResolvers: [],
      resolveUrlFn: (url) => url,
    }
    const value = '<iframe src="custom-scheme://payload"></iframe>'
    const expected = '<iframe src="custom-scheme://payload"></iframe>'

    expect(await transform(value, customContext)).toEqualHtml(expected)
  })

  describe('non-iframe carriers', () => {
    it('should replace an <object data> carrier with a placeholder', async () => {
      const value = '<object data="https://example.com/v/x"></object>'
      const expected = html`
        <div data-embed-src="https://example.com/v/x"></div>
      `

      expect(await transform(value, withNoResolvers)).toEqualHtml(expected)
    })

    it('should replace an <embed src> carrier with a placeholder', async () => {
      const value = '<embed src="https://example.com/e/x">'
      const expected = html`
        <div data-embed-src="https://example.com/e/x"></div>
      `

      expect(await transform(value, withNoResolvers)).toEqualHtml(expected)
    })

    it('should clean a generic iframe src with the provided cleanUrlFn', async () => {
      const context: TransformContext = {
        ...withNoResolvers,
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const value = '<iframe src="https://widget.example.com/thing?utm_source=feed"></iframe>'
      const expected = html`
        <div data-embed-src="https://widget.example.com/thing"></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should hand the cleaner an unclaimed frame src as written', async () => {
      const context: TransformContext = {
        ...withNoResolvers,
        cleanUrlFn: (url) => url,
      }
      const value =
        '<iframe src="https://widget.example.com/embed/search=a&amp;sort=-created"></iframe>'
      const expected = html`
        <div data-embed-src="https://widget.example.com/embed/search=a&amp;sort=-created"></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should clean a non-iframe carrier src with the provided cleanUrlFn', async () => {
      const context: TransformContext = {
        ...withNoResolvers,
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const value = '<object data="https://example.com/v/x?utm_source=feed"></object>'
      const expected = html`
        <div data-embed-src="https://example.com/v/x"></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    // A resolver that carries its url out of the markup rather than minting it from an id
    // hands over whatever the publisher pasted, so it is cleaned like every other url here.
    it('should clean a resolver url with the provided cleanUrlFn', async () => {
      const urlResolver: WidgetResolver = {
        step: 'block',
        kind: 'embed',
        selector: 'iframe[src*="example.com"]',
        extract: () => ({
          provider: 'example',
          src: 'https://example.com/e/x',
          url: 'https://example.com/watch/x?utm_source=feed',
        }),
      }
      const context: TransformContext = {
        ...baseContext,
        widgetResolvers: [urlResolver],
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const value = '<iframe src="https://example.com/e/x"></iframe>'
      const expected = html`
        <div
          data-embed-provider="example"
          data-embed-src="https://example.com/e/x"
          data-embed-url="https://example.com/watch/x"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep the carrier as published when the cleanUrlFn answers with nothing', async () => {
      const urlResolver: WidgetResolver = {
        step: 'block',
        kind: 'embed',
        selector: 'iframe[src*="example.com"]',
        extract: () => ({
          provider: 'example',
          src: 'https://example.com/e/x',
          url: 'https://example.com/watch/x',
        }),
      }
      const context: TransformContext = {
        ...baseContext,
        widgetResolvers: [urlResolver],
        cleanUrlFn: () => '',
      }
      const value = '<iframe src="https://example.com/e/x"></iframe>'

      expect(await transform(value, context)).toEqualHtml(value)
    })

    const refusedPlayers = [
      '<iframe src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></iframe>',
      '<embed src="https://vimeo.com/moogaloop.swf?clip_id=76979871">',
      '<video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ" controls></video>',
    ]

    it.each(refusedPlayers)('should keep %s when cleanUrlFn refuses its player', async (value) => {
      const context: TransformContext = {
        ...baseContext,
        widgetResolvers: [youtubeIframeEmbedResolver, vimeoIframeEmbedResolver],
        cleanUrlFn: (url) => {
          return url.includes('/embed/') || url.includes('player.vimeo.com') ? undefined : url
        },
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should keep the credit links beside a player cleanUrlFn refuses', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1"></iframe>
        <div>
          <a href="https://soundcloud.com/artist">Artist</a> ·
          <a href="https://soundcloud.com/artist/track">Track title</a>
        </div>
      `
      const context: TransformContext = {
        ...baseContext,
        widgetResolvers: [soundcloudEmbedResolver],
        cleanUrlFn: (url) => (url.includes('w.soundcloud.com') ? undefined : url),
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should keep the frame when cleanUrlFn refuses the file its resolver reads', async () => {
      const fileResolver: WidgetResolver = {
        step: 'block',
        kind: 'media',
        selector: 'iframe[src*="example.com"]',
        extract: () => ({ tag: 'audio', src: 'https://example.com/one.mp3' }),
      }
      const context: TransformContext = {
        ...baseContext,
        widgetResolvers: [fileResolver],
        cleanUrlFn: (url) => (url.endsWith('.mp3') ? undefined : url),
      }
      const value = '<iframe src="https://example.com/player/one"></iframe>'

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should leave an empty iframe with no recoverable content', async () => {
      const value = '<iframe src="about:blank"></iframe>'

      expect(await transform(value, withNoResolvers)).toEqualHtml(value)
    })
  })

  // No browser runs a `.swf` since 2021. An object keeps the fallback children a browser shows
  // in its place, a bare embed has none, and the Flash resolvers run first either way.
  describe('dead Flash carriers', () => {
    it('should drop a bare <embed> pointing at a .swf', async () => {
      const value = html`
        <p>Before</p>
        <embed src="https://example.com/player.swf" />
        <p>After</p>
      `
      const expected = html`
        <p>Before</p>
        <p>After</p>
      `

      expect(await transform(value, withNoResolvers)).toEqualHtml(expected)
    })

    it('should keep an <embed> nested in an object shell', async () => {
      const value = html`
        <object
          width="400"
          height="300"
        >
          <param
            name="movie"
            value="https://example.com/player.swf"
          />
          <embed
            src="https://example.com/player.swf"
            width="400"
            height="300"
          />
        </object>
      `
      const expected = html`
        <object
          width="400"
          height="300"
        >
          <param
            value="https://example.com/player.swf"
            name="movie"
          ></param>
          <embed
            src="https://example.com/player.swf"
            width="400"
            height="300"
          ></embed>
        </object>
      `

      expect(await transform(value, withNoResolvers)).toEqualHtml(expected)
    })

    it('should keep an <embed> wrapped deeper inside an object', async () => {
      const value = html`
        <object>
          <param name="movie" value="https://example.com/player.swf" />
          <div>
            <embed src="https://example.com/player.swf" />
          </div>
        </object>
      `
      const expected = html`
        <object>
          <param value="https://example.com/player.swf" name="movie"></param>
          <div>
            <embed src="https://example.com/player.swf"></embed>
          </div>
        </object>
      `

      expect(await transform(value, withNoResolvers)).toEqualHtml(expected)
    })

    it('should let a resolver claim a bare .swf <embed> before the drop', async () => {
      const value = '<embed src="http://vimeo.com/moogaloop.swf?clip_id=76979871">'
      const expected = html`
        <div
          data-embed-provider="vimeo"
          data-embed-id="76979871"
          data-embed-src="https://player.vimeo.com/video/76979871"
          data-embed-url="https://vimeo.com/76979871"
          data-embed-ratio="16/9"
        ></div>
      `

      expect(await transform(value, baseContext)).toEqualHtml(expected)
    })

    it('should leave an object and the fallback it holds untouched', async () => {
      const value = html`
        <object width="400" height="300" data="https://example.com/player.swf">
          <param name="movie" value="https://example.com/player.swf" />
          <a href="https://example.com/watch/1">Watch the video</a>
        </object>
      `
      const expected = html`
        <object
          width="400"
          height="300"
          data="https://example.com/player.swf"
        >
          <param
            value="https://example.com/player.swf"
            name="movie"
          ></param>
          <a href="https://example.com/watch/1">Watch the video</a>
        </object>
      `

      expect(await transform(value, withNoResolvers)).toEqualHtml(expected)
    })

    it('should still frame a carrier whose path only mentions swf outside the extension', async () => {
      const value = '<embed src="https://example.com/swfobject/player.html">'
      const expected = html`
        <div data-embed-src="https://example.com/swfobject/player.html"></div>
      `

      expect(await transform(value, withNoResolvers)).toEqualHtml(expected)
    })

    // The ordering contract with the resolvers: a repairable Flash carrier is claimed before
    // this skip ever sees it, so only what nothing could repair stays raw.
    it('should let a resolver claim a repairable .swf before the skip', async () => {
      const value = html`
        <div id="__ss_6435157">
          <object id="__sse6435157" width="425" height="355">
            <embed
              src="https://static.slidesharecdn.com/swf/ssplayer2.swf?doc=deck"
              width="425"
              height="355"
            ></embed>
          </object>
        </div>
      `
      const expected = html`
        <div id="__ss_6435157">
          <div
            data-embed-provider="slideshare"
            data-embed-id="6435157"
            data-embed-src="https://www.slideshare.net/slideshow/embed_code/6435157"
            data-embed-ratio="595/485"
          ></div>
        </div>
      `

      expect(await transform(value, baseContext)).toEqualHtml(expected)
    })

    it('should be idempotent', async () => {
      const value = '<p>Before</p><embed src="https://example.com/player.swf"><p>After</p>'
      const once = await transform(value, withNoResolvers)
      const twice = await transform(once, withNoResolvers)

      expect(twice).toEqualHtml(once)
    })
  })

  // A url-keyed resolver claims these before the provider-less fallback above sees them,
  // which is the difference between a placeholder holding a dead .swf link and a real one.
  describe('provider resolution on non-iframe carriers', () => {
    it('should resolve a provider from an <embed src> carrier', async () => {
      const value = html`
        <embed
          src="https://www.youtube.com/v/dQw4w9WgXcQ"
          width="425"
          height="350"
        >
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

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should resolve a provider from an <object data> carrier', async () => {
      const value = '<object data="https://www.youtube.com/v/dQw4w9WgXcQ"></object>'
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

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should emit one placeholder for an <object> wrapping an <embed>', async () => {
      const value = html`
        <object data="https://www.youtube.com/v/dQw4w9WgXcQ">
          <embed src="https://www.youtube.com/v/dQw4w9WgXcQ" />
        </object>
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

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should read the Flash parameter form that carries no question mark', async () => {
      const value = '<embed src="https://www.youtube.com/v/dQw4w9WgXcQ&hl=en_US&fs=1">'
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

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should replace the Flash shell rather than the carrier inside it', async () => {
      const value = html`
        <object width="425" height="350" classid="clsid:d27cdb6e-ae6d-11cf-96b8-444553540000">
          <param name="allowfullscreen" value="true" />
          <param name="src" value="https://www.youtube.com/v/dQw4w9WgXcQ" />
          <embed src="https://www.youtube.com/v/dQw4w9WgXcQ" width="425" height="350" />
        </object>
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

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a Flash shell that holds the publisher own fallback', async () => {
      const value = html`
        <object width="425" height="350">
          <param name="src" value="https://www.youtube.com/v/dQw4w9WgXcQ" />
          <embed src="https://www.youtube.com/v/dQw4w9WgXcQ" />
          <p>Your browser cannot play this video.</p>
        </object>
      `
      const expected = html`
        <object
          width="425"
          height="350"
        >
          <param
            value="https://www.youtube.com/v/dQw4w9WgXcQ"
            name="src"
          ></param>
          <div
            data-embed-provider="youtube"
            data-embed-id="dQw4w9WgXcQ"
            data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
            data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
            data-embed-ratio="16/9"
          ></div>
          <p>Your browser cannot play this video.</p>
        </object>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should replace a Flash shell whose carrier sits in a <div>', async () => {
      const value = html`
        <object width="425" height="344">
          <param name="movie" value="http://www.youtube.com/v/uM6HzFWFHoI&amp;hl=es&amp;fs=1" />
          <param name="allowFullScreen" value="true" />
          <div align="center">
            <embed src="http://www.youtube.com/v/uM6HzFWFHoI&amp;hl=es&amp;fs=1" width="425" height="344" />
          </div>
        </object>
      `
      const expected = html`
        <div
          data-embed-provider="youtube"
          data-embed-id="uM6HzFWFHoI"
          data-embed-src="https://www.youtube.com/embed/uM6HzFWFHoI"
          data-embed-url="https://www.youtube.com/watch?v=uM6HzFWFHoI"
          data-embed-thumbnail="https://i.ytimg.com/vi/uM6HzFWFHoI/hqdefault.jpg"
          data-embed-ratio="16/9"
        ></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should replace a Flash shell with <br> between its params', async () => {
      const value = html`
        <object width="425" height="350">
          <br />
          <param name="movie" value="http://www.youtube.com/v/GFUa7bjNsZk" />
          <br />
          <param name="wmode" value="transparent" />
          <br />
          <embed src="http://www.youtube.com/v/GFUa7bjNsZk" width="425" height="350" />
          <br />
        </object>
      `
      const expected = html`
        <div
          data-embed-provider="youtube"
          data-embed-id="GFUa7bjNsZk"
          data-embed-src="https://www.youtube.com/embed/GFUa7bjNsZk"
          data-embed-url="https://www.youtube.com/watch?v=GFUa7bjNsZk"
          data-embed-thumbnail="https://i.ytimg.com/vi/GFUa7bjNsZk/hqdefault.jpg"
          data-embed-ratio="16/9"
        ></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a Flash shell whose carrier wrapper holds the publisher text', async () => {
      const value = html`
        <object width="425" height="344">
          <param name="movie" value="http://www.youtube.com/v/uM6HzFWFHoI" />
          <div>
            Watch the video:
            <embed src="http://www.youtube.com/v/uM6HzFWFHoI" />
          </div>
        </object>
      `
      const expected = html`
        <object
          width="425"
          height="344"
        >
          <param
            value="http://www.youtube.com/v/uM6HzFWFHoI"
            name="movie"
          ></param>
          <div>
            Watch the video:
            <div
              data-embed-provider="youtube"
              data-embed-id="uM6HzFWFHoI"
              data-embed-src="https://www.youtube.com/embed/uM6HzFWFHoI"
              data-embed-url="https://www.youtube.com/watch?v=uM6HzFWFHoI"
              data-embed-thumbnail="https://i.ytimg.com/vi/uM6HzFWFHoI/hqdefault.jpg"
              data-embed-ratio="16/9"
            ></div>
          </div>
        </object>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should replace a Flash shell whose nested object carrier holds fallback text', async () => {
      const value = html`
        <object classid="clsid:D27CDB6E-AE6D-11cf-96B8-444553540000" width="640" height="385">
          <param name="movie" value="https://www.youtube.com/v/v7Ist21lPLU&amp;fmt=18" />
          <param name="allowfullscreen" value="true" />
          <!--[if gte IE 7]>-->
          <object type="application/x-shockwave-flash" data="https://www.youtube.com/v/v7Ist21lPLU&amp;fmt=18" width="640" height="385">
            <param name="allowfullscreen" value="true" />
            <!--<![endif]-->
            <p>You are missing some Flash content that should appear here! Perhaps your browser cannot display it, or maybe it did not initialize correctly.</p>
            <!--[if gte IE 7]>-->
          </object>
          <!--<![endif]-->
        </object>
      `
      const expected = html`
        <div
          data-embed-provider="youtube"
          data-embed-id="v7Ist21lPLU"
          data-embed-src="https://www.youtube.com/embed/v7Ist21lPLU"
          data-embed-url="https://www.youtube.com/watch?v=v7Ist21lPLU"
          data-embed-thumbnail="https://i.ytimg.com/vi/v7Ist21lPLU/hqdefault.jpg"
          data-embed-ratio="16/9"
        ></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a Flash shell whose carrier sits in a link', async () => {
      const value = html`
        <object width="320" height="200">
          <param name="movie" value="http://www.youtube.com/v/LLcTGKByzno&amp;hl=en_US&amp;fs=1" />
          <a href="http://www.youtube.com/watch?v=LLcTGKByzno">
            <embed src="http://www.youtube.com/v/LLcTGKByzno&amp;hl=en_US&amp;fs=1" width="320" height="200" />
          </a>
        </object>
      `
      const expected = html`
        <object
          width="320"
          height="200"
        >
          <param
            value="http://www.youtube.com/v/LLcTGKByzno&amp;hl=en_US&amp;fs=1"
            name="movie"
          ></param>
          <a href="http://www.youtube.com/watch?v=LLcTGKByzno">
            <div
              data-embed-provider="youtube"
              data-embed-id="LLcTGKByzno"
              data-embed-src="https://www.youtube.com/embed/LLcTGKByzno"
              data-embed-url="https://www.youtube.com/watch?v=LLcTGKByzno"
              data-embed-thumbnail="https://i.ytimg.com/vi/LLcTGKByzno/hqdefault.jpg"
              data-embed-ratio="16/9"
            ></div>
          </a>
        </object>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep the placeholder of an earlier carrier in the same object', async () => {
      const value = html`
        <object class="zb-embed">
          <iframe src="https://www.youtube.com/embed/l2_AaJUj-bs" width="560" height="315"></iframe>
          <iframe src="https://www.youtube.com/embed/ZGacBF1zTGI" width="560" height="315"></iframe>
        </object>
      `
      const expected = html`
        <object class="zb-embed">
          <div
            data-embed-provider="youtube"
            data-embed-id="l2_AaJUj-bs"
            data-embed-src="https://www.youtube.com/embed/l2_AaJUj-bs"
            data-embed-url="https://www.youtube.com/watch?v=l2_AaJUj-bs"
            data-embed-thumbnail="https://i.ytimg.com/vi/l2_AaJUj-bs/hqdefault.jpg"
            data-embed-ratio="16/9"
          ></div>
          <div
            data-embed-provider="youtube"
            data-embed-id="ZGacBF1zTGI"
            data-embed-src="https://www.youtube.com/embed/ZGacBF1zTGI"
            data-embed-url="https://www.youtube.com/watch?v=ZGacBF1zTGI"
            data-embed-thumbnail="https://i.ytimg.com/vi/ZGacBF1zTGI/hqdefault.jpg"
            data-embed-ratio="16/9"
          ></div>
        </object>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should leave a non-provider carrier to the generic placeholder', async () => {
      const value = '<embed src="https://example.com/player/embed.html">'
      const expected = html`
        <div data-embed-src="https://example.com/player/embed.html"></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  it('should be idempotent', async () => {
    const value = html`
      <p>Text</p>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})

const uploadId = 'de58e4a3-5505-45a7-8abc-b46c5c0f6e7a'

// The two parsers order attributes differently and serialize `controls` with and without a
// value, so a case that mints a media element compares through the normalizing matcher.
describeForEachParser('convertWidgets (media results)', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [convertWidgets(context)])
  }

  const withResolver = (resolver: WidgetResolver): TransformContext => {
    return { ...baseContext, widgetResolvers: [resolver] }
  }

  it('should replace a container with a video element carrying controls', async () => {
    const value = `<div class="native-video-embed" data-attrs='{"mediaUploadId":"${uploadId}"}'></div>`
    const expected =
      '<video src="https://api.substack.com/api/v1/video/upload/de58e4a3-5505-45a7-8abc-b46c5c0f6e7a/src" controls></video>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should replace an audio container with an audio element', async () => {
    const value = `<div class="native-audio-embed" data-attrs='{"mediaUploadId":"${uploadId}"}'></div>`
    const expected =
      '<audio src="https://api.substack.com/api/v1/video/upload/de58e4a3-5505-45a7-8abc-b46c5c0f6e7a/src" controls></audio>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave a container its resolver rejects', async () => {
    const value = '<div class="native-video-embed"></div>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should run media and embed resolvers from the one array', async () => {
    const value = html`
      <div class="native-video-embed" data-attrs='{"mediaUploadId":"${uploadId}"}'></div>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
    `
    const expected = html`
      <video
        src="https://api.substack.com/api/v1/video/upload/de58e4a3-5505-45a7-8abc-b46c5c0f6e7a/src"
        controls=""
      ></video>
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should clean a media src with the provided cleanUrlFn', async () => {
    const context: TransformContext = {
      ...withResolver(tumblrMediaResolver),
      cleanUrlFn: (url) => url.replace('http://www.podtrac.com/pts/redirect.mp3/', 'http://'),
    }
    const value = html`
      <iframe
        class="tumblr_audio_player tumblr_audio_player_127428120413"
        src="https://wehavesuchfilmstoshowyou.tumblr.com/post/127428120413/audio_player_iframe/wehavesuchfilmstoshowyou/tumblr_ntk06kXey81twzean?audio_file=http%3A%2F%2Fwww.podtrac.com%2Fpts%2Fredirect.mp3%2Fstormsabrewin.org%2Fihaventseenthat%2Fihaventseenthat_065.mp3"
      ></iframe>
    `
    const expected = html`
      <audio
        src="http://stormsabrewin.org/ihaventseenthat/ihaventseenthat_065.mp3"
        controls
      ></audio>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should keep the media carrier as published when the cleanUrlFn answers with nothing', async () => {
    const context: TransformContext = {
      ...withResolver(tumblrMediaResolver),
      cleanUrlFn: () => '',
      matchUrlFn: (url) => url,
    }
    const value = html`
      <iframe
        class="tumblr_audio_player tumblr_audio_player_127428120413"
        src="https://wehavesuchfilmstoshowyou.tumblr.com/post/127428120413/audio_player_iframe/wehavesuchfilmstoshowyou/tumblr_ntk06kXey81twzean?audio_file=http%3A%2F%2Fwww.podtrac.com%2Fpts%2Fredirect.mp3%2Fstormsabrewin.org%2Fihaventseenthat%2Fihaventseenthat_065.mp3"
      ></iframe>
    `

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should write a poster onto a video', async () => {
    const posterResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.poster-embed',
      extract: () => ({
        tag: 'video',
        src: 'https://example.com/clip.mp4',
        poster: 'https://example.com/still.jpg',
      }),
    }
    const value = '<div class="poster-embed"></div>'
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        poster="https://example.com/still.jpg"
      ></video>
    `

    expect(await transform(value, withResolver(posterResolver))).toEqualHtml(expected)
  })

  it('should clean a poster with the provided cleanUrlFn', async () => {
    const posterResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.poster-embed',
      extract: () => ({
        tag: 'video',
        src: 'https://example.com/clip.mp4',
        poster: 'https://example.com/still.jpg?utm_source=feed',
      }),
    }
    const context: TransformContext = {
      ...withResolver(posterResolver),
      cleanUrlFn: (url) => url.split('?')[0] ?? url,
    }
    const value = '<div class="poster-embed"></div>'
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        poster="https://example.com/still.jpg"
      ></video>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should not write a poster onto an audio element', async () => {
    const posterResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.poster-embed',
      extract: () => ({
        tag: 'audio',
        src: 'https://example.com/track.mp3',
        poster: 'https://example.com/still.jpg',
      }),
    }
    const value = '<div class="poster-embed"></div>'
    const expected = '<audio src="https://example.com/track.mp3" controls></audio>'

    expect(await transform(value, withResolver(posterResolver))).toEqualHtml(expected)
  })

  // `width` and `height` are not valid on <audio>, so a resolver stating them describes a box
  // the element cannot have.
  it('should not write dimensions onto an audio element', async () => {
    const sizedResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.poster-embed',
      extract: () => ({
        tag: 'audio',
        src: 'https://example.com/track.mp3',
        width: 480,
        height: 270,
      }),
    }
    const value = '<div class="poster-embed"></div>'
    const expected = '<audio src="https://example.com/track.mp3" controls></audio>'

    expect(await transform(value, withResolver(sizedResolver))).toEqualHtml(expected)
  })

  // A native element has nowhere to put a name, so a title travels in a figcaption beside it.
  it('should hang a stated title off the media in a figcaption', async () => {
    const titledResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.titled-embed',
      extract: () => ({
        tag: 'audio',
        src: 'https://example.com/track.mp3',
        title: 'Track title',
      }),
    }
    const value = '<div class="titled-embed"></div>'
    const expected = html`
      <figure>
        <audio
          src="https://example.com/track.mp3"
          controls
        ></audio>
        <figcaption>Track title</figcaption>
      </figure>
    `

    expect(await transform(value, withResolver(titledResolver))).toEqualHtml(expected)
  })

  it('should mint the bare element when the title is nothing but whitespace', async () => {
    const blankTitleResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.titled-embed',
      extract: () => ({ tag: 'audio', src: 'https://example.com/track.mp3', title: '   ' }),
    }
    const value = '<div class="titled-embed"></div>'
    const expected = '<audio src="https://example.com/track.mp3" controls></audio>'

    expect(await transform(value, withResolver(blankTitleResolver))).toEqualHtml(expected)
  })

  // The markup already gives the player a figure to sit in, which is where a caption of the
  // author's own hangs, so a second one around it would nest two figures for one player.
  it('should add no figure around media landing inside one already', async () => {
    const titledResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.titled-embed',
      extract: () => ({
        tag: 'audio',
        src: 'https://example.com/track.mp3',
        title: 'Track title',
      }),
    }
    const value = html`
      <figure>
        <div class="titled-embed"></div>
        <figcaption>The author's own caption</figcaption>
      </figure>
    `
    const expected = html`
      <figure>
        <audio
          src="https://example.com/track.mp3"
          controls
        ></audio>
        <figcaption>The author's own caption</figcaption>
      </figure>
    `

    expect(await transform(value, withResolver(titledResolver))).toEqualHtml(expected)
  })

  it('should await an async media resolver', async () => {
    const asyncResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: '.async-embed',
      extract: async () => ({ tag: 'video', src: 'https://example.com/clip.mp4' }),
    }
    const value = '<div class="async-embed"></div>'
    const expected = '<video src="https://example.com/clip.mp4" controls></video>'

    expect(await transform(value, withResolver(asyncResolver))).toEqualHtml(expected)
  })

  it('should be idempotent', async () => {
    const value = `<div class="native-video-embed" data-attrs='{"mediaUploadId":"${uploadId}"}'></div>`
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })

  describe('bare media files framed as embeds', () => {
    it('should play an iframe framing a video file as a video element', async () => {
      const value = html`
        <iframe
          src="https://cdn.example.com/clip.mp4"
          width="640"
          height="360"
        ></iframe>
      `
      const expected = html`
        <video
          src="https://cdn.example.com/clip.mp4"
          controls=""
        ></video>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should play an object framing an audio file as an audio element', async () => {
      const value = '<object data="https://cdn.example.com/ep.mp3"></object>'
      const expected = html`
        <audio
          src="https://cdn.example.com/ep.mp3"
          controls=""
        ></audio>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    // MediaWiki serves `/wiki/File:Clip.webm` as HTML. The wikimedia resolver claims the frame
    // ahead of this branch, so the page arrives as its player rather than as a media element.
    it('should hand a MediaWiki video file page to its player', async () => {
      const value = html`
        <iframe
          src="https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes"
          width="640"
          height="360"
        ></iframe>
      `
      const expected = html`
        <div
          data-embed-provider="wikimedia"
          data-embed-id="Example.webm"
          data-embed-src="https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes"
          data-embed-url="https://commons.wikimedia.org/wiki/File:Example.webm"
          data-embed-thumbnail="https://commons.wikimedia.org/wiki/Special:FilePath/Example.webm?width=960"
          data-embed-ratio="16/9"
          data-embed-title="Example"
        ></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should play a MediaWiki audio file page as the file itself', async () => {
      const value =
        '<iframe src="https://en.wikipedia.org/wiki/File:Song.ogg?embedplayer=yes"></iframe>'
      const expected = html`
        <figure>
          <audio controls src="https://en.wikipedia.org/wiki/Special:FilePath/Song.ogg"></audio>
          <figcaption>Song</figcaption>
        </figure>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should not play a MediaWiki file page named by a title parameter', async () => {
      const value =
        '<iframe src="https://commons.wikimedia.org/w/index.php?title=File:Clip.webm"></iframe>'
      const expected = html`
        <div data-embed-src="https://commons.wikimedia.org/w/index.php?title=File:Clip.webm"></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should still play a media file carrying a query string', async () => {
      const value = '<iframe src="https://cdn.example.com/clip.webm?token=abc"></iframe>'
      const expected = html`
        <video
          src="https://cdn.example.com/clip.webm?token=abc"
          controls=""
        ></video>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should still play a media file whose name carries a colon', async () => {
      const value = '<iframe src="https://cdn.example.com/rec/2026-09-11T10:30:00.mp4"></iframe>'
      const expected = html`
        <video src="https://cdn.example.com/rec/2026-09-11T10:30:00.mp4" controls=""></video>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should still play a media file whose title parameter carries a colon', async () => {
      const value =
        '<iframe src="https://cdn.example.com/clip.mp4?title=Chapter+1:+Intro"></iframe>'
      const expected = html`
        <video src="https://cdn.example.com/clip.mp4?title=Chapter+1:+Intro" controls=""></video>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should still play a media file served from an index.php route', async () => {
      const value =
        '<iframe src="https://cdn.example.com/player/index.php?title=My+Show&amp;file=clip.mp4"></iframe>'
      const expected = html`
        <video
          src="https://cdn.example.com/player/index.php?title=My+Show&amp;file=clip.mp4"
          controls=""
        ></video>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should play an iframe framing an aac file as an audio element', async () => {
      const value = '<iframe src="https://cdn.example.com/ep.aac"></iframe>'
      const expected = html`
        <audio
          src="https://cdn.example.com/ep.aac"
          controls=""
        ></audio>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    // A manifest plays natively only in Safari, so it stays an embed placeholder.
    it('should keep a streaming manifest as a placeholder', async () => {
      const value = '<iframe src="https://stream.example.com/live/index.m3u8"></iframe>'
      const expected = html`
        <div data-embed-src="https://stream.example.com/live/index.m3u8"></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('containers parking a media url in an attribute', () => {
    it('should convert a Discourse video placeholder', async () => {
      const value = html`
        <div
          class="video-placeholder-container"
          data-video-src="https://cdn.example.com/clip.mp4"
        ></div>
      `
      const expected = '<video src="https://cdn.example.com/clip.mp4" controls></video>'

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('post fields', () => {
    const postResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="post.example"]',
      extract: () => ({
        provider: 'example',
        src: 'https://post.example/embed/1',
        publisher: 'r/example',
        date: '2018.10.14',
      }),
    }
    const withPostResolver: TransformContext = {
      ...baseContext,
      widgetResolvers: [postResolver],
    }
    const value = '<iframe src="https://post.example/embed/1"></iframe>'

    it('should write publisher and date as placeholder attributes', async () => {
      const expected = html`
        <div
          data-embed-provider="example"
          data-embed-src="https://post.example/embed/1"
          data-embed-publisher="r/example"
          data-embed-date="2018.10.14"
        ></div>
      `

      expect(await transform(value, withPostResolver)).toEqualHtml(expected)
    })

    it('should normalize the date through parseDateFn', async () => {
      const parseDateFn = (raw: string) => raw.replaceAll('.', '-')
      const expected = html`
        <div
          data-embed-provider="example"
          data-embed-src="https://post.example/embed/1"
          data-embed-publisher="r/example"
          data-embed-date="2018-10-14"
        ></div>
      `

      expect(await transform(value, { ...withPostResolver, parseDateFn })).toEqualHtml(expected)
    })

    it('should keep the raw date when parseDateFn returns undefined', async () => {
      const parseDateFn = () => undefined
      const expected = html`
        <div
          data-embed-provider="example"
          data-embed-src="https://post.example/embed/1"
          data-embed-publisher="r/example"
          data-embed-date="2018.10.14"
        ></div>
      `

      expect(await transform(value, { ...withPostResolver, parseDateFn })).toEqualHtml(expected)
    })
  })
})

describeForEachParser('convertWidgets (media elements naming a platform page)', (parseHtml) => {
  const withDefaultResolvers: TransformContext = {
    ...baseContext,
    widgetResolvers: defaultWidgetResolvers,
  }

  const transform = (value: string) => {
    return applyDomTransforms(parseHtml(value), [convertWidgets(withDefaultResolvers)])
  }

  it('should frame a WordPress video shortcode naming a YouTube watch page', async () => {
    const value = html`
      <video
        class="wp-video-shortcode"
        id="video-4724-3"
        preload="none"
        controls="controls"
      ><source type="video/youtube" src="https://www.youtube.com/watch?v=qa-d1guhpb4&amp;_=3"></video>
    `
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="qa-d1guhpb4"
        data-embed-src="https://www.youtube.com/embed/qa-d1guhpb4"
        data-embed-url="https://www.youtube.com/watch?v=qa-d1guhpb4"
        data-embed-thumbnail="https://i.ytimg.com/vi/qa-d1guhpb4/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should frame a video whose own src names a youtu.be page', async () => {
    const value = '<video src="https://youtu.be/P9cxtTYHjSQ"></video>'
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="P9cxtTYHjSQ"
        data-embed-src="https://www.youtube.com/embed/P9cxtTYHjSQ"
        data-embed-url="https://www.youtube.com/watch?v=P9cxtTYHjSQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/P9cxtTYHjSQ/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should frame an audio element naming a Google Drive file page at the audio player height', async () => {
    const value = html`
      <audio controls>
        <source
          src="https://drive.google.com/file/d/1GRb_urzw2vn0JGKamTE70NIoELiXbAJA/view?usp=sharing"
          type="audio/mpeg"
        >
        Tu navegador no soporta la etiqueta de audio.
      </audio>
    `
    const expected = html`
      <div
        data-embed-provider="googledrive"
        data-embed-id="1GRb_urzw2vn0JGKamTE70NIoELiXbAJA"
        data-embed-src="https://drive.google.com/file/d/1GRb_urzw2vn0JGKamTE70NIoELiXbAJA/preview"
        data-embed-url="https://drive.google.com/file/d/1GRb_urzw2vn0JGKamTE70NIoELiXbAJA/view"
        data-embed-height="252"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should carry the poster as the thumbnail', async () => {
    const value = html`
      <video
        class="sc_video"
        src="https://player.vimeo.com/video/71168250"
        poster="https://example.com/poster.jpg"
        controls="controls"
      ></video>
    `
    const expected = html`
      <div
        data-embed-provider="vimeo"
        data-embed-id="71168250"
        data-embed-src="https://player.vimeo.com/video/71168250"
        data-embed-url="https://vimeo.com/71168250"
        data-embed-thumbnail="https://example.com/poster.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep a video that also names a real file', async () => {
    const value = html`
      <video controls>
        <source type="video/mp4" src="https://example.com/uploads/talk.mp4">
        <source type="video/webm" src="https://youtu.be/i9CIBR0jKB8">
      </video>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep a media file on a host whose resolver claims it', async () => {
    const value =
      '<video controls src="https://player.vimeo.com/progressive_redirect/playback/15258345/rendition/720p/file.mp4?loc=external"></video>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep a Google Drive direct download', async () => {
    const value = html`
      <audio controls>
        <source
          src="https://drive.google.com/uc?export=download&amp;id=1xj9_ppcJkXpSGK9bjYTEX1KzQyML1xyC"
          type="audio/mp3"
        >
      </audio>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep a page no resolver claims', async () => {
    const value = '<video><source src="http://www.youtube.com/watch?v=kShmImcTvyIL"></video>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep a video whose other source no resolver claims', async () => {
    const value = html`
      <video controls>
        <source type="application/x-mpegURL" src="https://cdn.example.com/live/master.m3u8">
        <source src="https://youtu.be/i9CIBR0jKB8">
      </video>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave an element to a resolver that claims it', async () => {
    // Constructed: a resolver claiming the <audio> itself, the way a platform's audio bar does.
    const audioResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'audio.podcast-player',
      extract: () => ({
        provider: 'example',
        src: 'https://player.example/episode/1',
        height: 30,
      }),
    }
    const context: TransformContext = {
      ...baseContext,
      widgetResolvers: [audioResolver, ...defaultWidgetResolvers],
    }
    const value = html`
      <audio
        class="podcast-player"
        src="https://youtu.be/P9cxtTYHjSQ"
      ></audio>
    `
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://player.example/episode/1"
        data-embed-height="30"
      ></div>
    `

    const converted = await applyDomTransforms(parseHtml(value), [convertWidgets(context)])

    expect(converted).toEqualHtml(expected)
  })

  it('should leave the element and its companion markup to the resolver that claims it', async () => {
    // Constructed: a resolver that reads and removes its credit sibling, as SoundCloud's does.
    const creditResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'audio.podcast-player',
      extract: (element) => {
        const credit = element.nextElementSibling
        const title = credit?.textContent ?? undefined
        credit?.remove()

        return {
          provider: 'example',
          src: 'https://player.example/1',
          height: 30,
          title,
        }
      },
    }
    const context: TransformContext = {
      ...baseContext,
      widgetResolvers: [creditResolver, ...defaultWidgetResolvers],
    }
    const value = html`
      <audio
        class="podcast-player"
        src="https://youtu.be/P9cxtTYHjSQ"
      ></audio>
      <div class="credit">Episode 1</div>
    `
    const expected = html`
      <div
        data-embed-provider="example"
        data-embed-src="https://player.example/1"
        data-embed-height="30"
        data-embed-title="Episode 1"
      ></div>
    `

    const converted = await applyDomTransforms(parseHtml(value), [convertWidgets(context)])

    expect(converted).toEqualHtml(expected)
  })

  it('should frame an element whose resolver selector matches but refuses it', async () => {
    // Constructed: a resolver selecting every <audio> that reads only its own platform's urls.
    const audioResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'audio',
      extract: () => undefined,
    }
    const context: TransformContext = {
      ...baseContext,
      widgetResolvers: [audioResolver, ...defaultWidgetResolvers],
    }
    const value = '<audio src="https://youtu.be/P9cxtTYHjSQ"></audio>'
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="P9cxtTYHjSQ"
        data-embed-src="https://www.youtube.com/embed/P9cxtTYHjSQ"
        data-embed-url="https://www.youtube.com/watch?v=P9cxtTYHjSQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/P9cxtTYHjSQ/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    const converted = await applyDomTransforms(parseHtml(value), [convertWidgets(context)])

    expect(converted).toEqualHtml(expected)
  })

  it('should remove the element when the post also frames the same file', async () => {
    const value = html`
      <audio controls>
        <source
          src="https://drive.google.com/file/d/1GRb_urzw2vn0JGKamTE70NIoELiXbAJA/view?usp=sharing"
          type="audio/mpeg"
        >
      </audio>
      <iframe
        src="https://drive.google.com/file/d/1GRb_urzw2vn0JGKamTE70NIoELiXbAJA/view?usp=sharing"
        width="600"
        height="400"
      ></iframe>
    `
    const expected = html`
      <div
        data-embed-provider="googledrive"
        data-embed-id="1GRb_urzw2vn0JGKamTE70NIoELiXbAJA"
        data-embed-src="https://drive.google.com/file/d/1GRb_urzw2vn0JGKamTE70NIoELiXbAJA/preview"
        data-embed-url="https://drive.google.com/file/d/1GRb_urzw2vn0JGKamTE70NIoELiXbAJA/view"
        data-embed-thumbnail="https://drive.google.com/thumbnail?id=1GRb_urzw2vn0JGKamTE70NIoELiXbAJA&sz=w640"
        data-embed-ratio="4/3"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should frame the element when the post frames another video', async () => {
    const value = html`
      <video controls src="https://youtu.be/qo2veCDcG_4"></video>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
    `
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="qo2veCDcG_4"
        data-embed-src="https://www.youtube.com/embed/qo2veCDcG_4"
        data-embed-url="https://www.youtube.com/watch?v=qo2veCDcG_4"
        data-embed-thumbnail="https://i.ytimg.com/vi/qo2veCDcG_4/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should frame the element when the post frames another player with no id', async () => {
    const value = html`
      <audio
        controls
        src="https://on.soundcloud.com/x3NpZ7LmQaB2"
      ></audio>
      <iframe src="https://w.soundcloud.com/player/?url=https%3A//on.soundcloud.com/Vb8TkR2yHs41"></iframe>
    `
    const expected = html`
      <div
        data-embed-provider="soundcloud"
        data-embed-src="https://w.soundcloud.com/player/?url=https://on.soundcloud.com/x3NpZ7LmQaB2"
        data-embed-height="166"
      ></div>
      <div
        data-embed-provider="soundcloud"
        data-embed-src="https://w.soundcloud.com/player/?url=https://on.soundcloud.com/Vb8TkR2yHs41"
        data-embed-height="166"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave a resolver its companion markup while checking the post for the same item', async () => {
    const value = html`
      <video
        class="wp-video-shortcode"
        id="video-4724-3"
        preload="none"
        controls="controls"
      ><source type="video/youtube" src="https://www.youtube.com/watch?v=qa-d1guhpb4&amp;_=3"></video>
      <iframe
        width="100%"
        height="166"
        src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/293&amp;color=%23ff5500"
      ></iframe>
      <div style="font-size: 10px; color: #cccccc;">
        <a href="https://soundcloud.com/forss" title="Forss" target="_blank">Forss</a> ·
        <a href="https://soundcloud.com/forss/flickermood" title="Flickermood" target="_blank">Flickermood</a>
      </div>
    `
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="qa-d1guhpb4"
        data-embed-src="https://www.youtube.com/embed/qa-d1guhpb4"
        data-embed-url="https://www.youtube.com/watch?v=qa-d1guhpb4"
        data-embed-thumbnail="https://i.ytimg.com/vi/qa-d1guhpb4/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
      <div
        data-embed-provider="soundcloud"
        data-embed-id="tracks/293"
        data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/293"
        data-embed-url="https://soundcloud.com/forss/flickermood"
        data-embed-height="166"
        data-embed-title="Flickermood"
        data-embed-author="Forss"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })
})
