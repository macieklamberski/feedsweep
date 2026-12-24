import { describe, expect, it, mock } from 'bun:test'
import { isHostOf } from 'trousse'
import { tidyContent } from '../index.js'
import {
  baseContext,
  createProxyUnwrapFn,
  describeForEachParser,
  html,
  resolverExtractor,
} from '../tests.js'
import type {
  CiteResolverResult,
  CleanUrlFn,
  EmbedResolverResult,
  MediaResolverResult,
  TransformContext,
  WidgetResolver,
} from '../types.js'
import { getUrlHooks, placeholderBaseUrl } from './urls.js'
import {
  atUsername,
  createCaptionedFigure,
  createCitePlaceholder,
  createEmbedPlaceholder,
  createIframe,
  createImage,
  createLinkedImage,
  createMarkupEmbedResolver,
  createMediaElement,
  createPlaceholder,
  createS9eEmbedResolver,
  createUrlEmbedResolver,
  embedCarrierSelector,
  findBareHandle,
  getEmbedSize,
  getNestedBaseUrl,
  matchNestedUrl,
  matchUrl,
  normalizeEmbedFields,
  parseWrittenUrlOnHosts,
  prepareCiteMetadata,
  prepareEmbedMetadata,
  readCarrierUrl,
  readPlayer,
  readS9eFragment,
  readWrittenCarrierUrl,
  resolveEmbedProbe,
  resolveNestedUrl,
  setDimensions,
  toPlayerKey,
  updateCitePlaceholder,
  updateEmbedPlaceholder,
} from './widgets.js'

// What a stub platform's snippet writes where the item's own fields belong.
const playerLabelRegex = /^example player$/
const typeLabelRegex = /^video$/
const utmParamRegex = /[?&]utm_\w+=\w+/g
const utmSourceRegex = /[?&]utm_source=[^&]*/

describeForEachParser('createEmbedPlaceholder', (parseHtml) => {
  it('should leave the placeholder empty', () => {
    const document = parseHtml('')
    const element = createEmbedPlaceholder(document, {
      provider: 'custom',
      src: 'https://embed.example/abc',
      url: 'https://canonical.example/abc',
    })

    expect(element.childNodes.length).toBe(0)
  })

  describe('src wiring', () => {
    it('should write src as data-embed-src', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, {
        src: 'https://self-hosted.example/player',
      })

      expect(element.getAttribute('data-embed-src')).toBe('https://self-hosted.example/player')
    })

    it('should build a placeholder from src alone, with no provider', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, { src: 'https://embed.example/abc' })

      expect(element.hasAttribute('data-embed-provider')).toBe(false)
      expect(element.getAttribute('data-embed-src')).toBe('https://embed.example/abc')
    })
  })

  describe('a size and a shape together', () => {
    it('should write the ratio when nothing measured the player', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, {
        src: 'https://embed.example/abc',
        ratio: '16/9',
      })

      const expected = html`
        <div
          data-embed-src="https://embed.example/abc"
          data-embed-ratio="16/9"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should drop the ratio when the metadata also states a size', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, {
        src: 'https://embed.example/abc',
        width: 560,
        height: 315,
        ratio: '16/9',
      })

      const expected = html`
        <div
          data-embed-src="https://embed.example/abc"
          data-embed-width="560"
          data-embed-height="315"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should drop the ratio when the metadata states a height alone', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, {
        src: 'https://embed.example/abc',
        height: 200,
        ratio: '16/9',
      })

      const expected = html`
        <div
          data-embed-src="https://embed.example/abc"
          data-embed-height="200"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should write the height offset beside the ratio', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, {
        src: 'https://embed.example/abc',
        ratio: '16/9',
        ratioHeightOffset: 175,
      })

      const expected = html`
        <div
          data-embed-src="https://embed.example/abc"
          data-embed-ratio="16/9"
          data-embed-ratio-height-offset="175"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should drop the height offset with the ratio when the metadata also states a size', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, {
        src: 'https://embed.example/abc',
        width: 560,
        height: 315,
        ratio: '16/9',
        ratioHeightOffset: 175,
      })

      const expected = html`
        <div
          data-embed-src="https://embed.example/abc"
          data-embed-width="560"
          data-embed-height="315"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should drop a height offset that comes with no ratio', () => {
      const document = parseHtml('')
      const element = createEmbedPlaceholder(document, {
        src: 'https://embed.example/abc',
        ratioHeightOffset: 175,
      })

      const expected = '<div data-embed-src="https://embed.example/abc"></div>'

      expect(element.outerHTML).toEqualHtml(expected)
    })
  })

  it.todo('should write the full metadata as data-embed-* attributes', () => {
    // Pass every EmbedResolverResult field and assert the complete placeholder markup.
  })
})

describeForEachParser('updateEmbedPlaceholder', (parseHtml) => {
  it('should write normalized metadata as data-embed-* attributes', () => {
    const document = parseHtml('')
    const element = document.createElement('div')

    updateEmbedPlaceholder(element, {
      src: 'https://embed.example/abc',
      title: 'Video title',
      duration: 125,
    })

    const expected = html`
      <div
        data-embed-src="https://embed.example/abc"
        data-embed-title="Video title"
        data-embed-duration="125"
      >
      </div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  // A later write means what it sets. This is what lets an enrichment pass, the platform's own API
  // answering about this exact embed, replace whatever a resolver read off the markup.
  it('should overwrite attributes already present on the element', () => {
    const document = parseHtml('')
    const element = document.createElement('div')
    element.setAttribute('data-embed-title', 'Original title')

    updateEmbedPlaceholder(element, {
      title: 'Replacement title',
      author: 'Channel name',
    })

    const expected = html`
      <div
        data-embed-title="Replacement title"
        data-embed-author="Channel name"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  // toEqualHtml sorts attributes, so the order is read off the element. linkedom puts a new
  // attribute first and jsdom last, and an enrichment pass writes after the resolver.
  it('should lay the attributes out in field order across writes', () => {
    const document = parseHtml('')
    const element = document.createElement('div')
    element.setAttribute('data-embed-custom', 'kept')

    updateEmbedPlaceholder(element, { src: 'https://embed.example/abc', title: 'Title' })
    updateEmbedPlaceholder(element, { provider: 'example', thumbnail: 'https://example.com/t.jpg' })

    const expected = [
      'data-embed-provider',
      'data-embed-src',
      'data-embed-thumbnail',
      'data-embed-title',
      'data-embed-custom',
    ]

    expect(element.getAttributeNames()).toEqual(expected)
  })

  it('should leave an attribute alone when the write does not set it', () => {
    const document = parseHtml('')
    const element = document.createElement('div')
    element.setAttribute('data-embed-title', 'Original title')

    updateEmbedPlaceholder(element, { author: 'Channel name' })

    const expected = html`
      <div
        data-embed-title="Original title"
        data-embed-author="Channel name"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  it('should trim values and skip whitespace-only ones', () => {
    const document = parseHtml('')
    const element = document.createElement('div')

    updateEmbedPlaceholder(element, {
      title: '  Video title  ',
      author: '   ',
    })

    const expected = '<div data-embed-title="Video title"></div>'

    expect(element.outerHTML).toEqualHtml(expected)
  })

  // Width and height are one measurement and land as one. Written as independent attributes
  // they once split: an enricher's width joined a resolver's fixed height and 560x190 described
  // a box nobody measured. An incoming size now clears the slot and lands whole.
  it('should replace the element size whole with the incoming pair', () => {
    const document = parseHtml('')
    const element = document.createElement('div')
    element.setAttribute('data-embed-height', '190')

    updateEmbedPlaceholder(element, {
      width: 560,
      height: 315,
    })

    const expected = html`
      <div
        data-embed-width="560"
        data-embed-height="315"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  // A lone incoming height is still the whole size: it must not gain the width the element had.
  it('should replace a pair with a lone incoming height, not merge them', () => {
    const document = parseHtml('')
    const element = document.createElement('div')
    element.setAttribute('data-embed-width', '640')
    element.setAttribute('data-embed-height', '360')

    updateEmbedPlaceholder(element, { height: 190 })

    const expected = '<div data-embed-height="190"></div>'

    expect(element.outerHTML).toEqualHtml(expected)
  })

  // A size and a shape never sit side by side. Whichever arrives later takes the slot whole,
  // since a later write is a better-informed one, and dimensions beat a ratio when both arrive at
  // once because they are the more specific claim.
  describe('a size arriving beside a shape', () => {
    it('should replace the ratio and its height offset with a size the enrichment brings', () => {
      const document = parseHtml('')
      const element = document.createElement('div')
      element.setAttribute('data-embed-ratio', '16/9')
      element.setAttribute('data-embed-ratio-height-offset', '175')

      updateEmbedPlaceholder(element, {
        width: 560,
        height: 315,
      })

      const expected = html`
        <div
          data-embed-width="560"
          data-embed-height="315"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should replace the ratio with a size the enrichment brings', () => {
      const document = parseHtml('')
      const element = document.createElement('div')
      element.setAttribute('data-embed-ratio', '16/9')

      updateEmbedPlaceholder(element, {
        width: 560,
        height: 315,
      })

      const expected = html`
        <div
          data-embed-width="560"
          data-embed-height="315"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should replace a stated size with a ratio the enrichment brings', () => {
      const document = parseHtml('')
      const element = document.createElement('div')
      element.setAttribute('data-embed-height', '200')

      updateEmbedPlaceholder(element, {
        ratio: '16/9',
        title: 'Episode title',
      })

      const expected = html`
        <div
          data-embed-ratio="16/9"
          data-embed-title="Episode title"
        >
        </div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })

    it('should keep the dimensions when a write brings both dimensions and a ratio', () => {
      const document = parseHtml('')
      const element = document.createElement('div')

      updateEmbedPlaceholder(element, {
        width: 640,
        height: 360,
        ratio: '16/9',
      })

      const expected = html`
        <div
          data-embed-width="640"
          data-embed-height="360"
        ></div>
      `

      expect(element.outerHTML).toEqualHtml(expected)
    })
  })
})

describeForEachParser('updateCitePlaceholder', (parseHtml) => {
  it('should write normalized fields as data-cite-* attributes', () => {
    const document = parseHtml('')
    const element = document.createElement('div')

    updateCitePlaceholder(element, {
      publisher: 'example.com',
      thumbnail: 'https://example.com/cover.jpg',
    })

    const expected = html`
      <div
        data-cite-publisher="example.com"
        data-cite-thumbnail="https://example.com/cover.jpg"
      >
      </div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  it('should overwrite attributes already present on the element', () => {
    const document = parseHtml('')
    const element = document.createElement('div')
    element.setAttribute('data-cite-title', 'Resolver title')

    updateCitePlaceholder(element, { title: 'Enrichment title', publisher: 'example.com' })

    const expected = html`
      <div
        data-cite-title="Enrichment title"
        data-cite-publisher="example.com"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  it('should lay the attributes out in field order across writes', () => {
    const document = parseHtml('')
    const element = document.createElement('div')

    updateCitePlaceholder(element, { title: 'Title', publisher: 'example.com' })
    updateCitePlaceholder(element, { provider: 'example', url: 'https://example.com/post' })

    const expected = [
      'data-cite-provider',
      'data-cite-url',
      'data-cite-title',
      'data-cite-publisher',
    ]

    expect(element.getAttributeNames()).toEqual(expected)
  })

  // An enricher passing a whole API payload through would otherwise turn every key of it
  // into an attribute, and a key that is not a valid attribute name would throw.
  it('should ignore keys that are not cite fields', () => {
    const document = parseHtml('')
    const element = document.createElement('div')
    const value = {
      title: 'Post title',
      media_key: '0b043233:b33b79b8',
      'invalid name': 'value',
    }

    updateCitePlaceholder(element, value)

    expect(element.outerHTML).toEqualHtml('<div data-cite-title="Post title"></div>')
  })
})

describeForEachParser('readS9eFragment', (parseHtml) => {
  const read = (value: string) => {
    const element = parseHtml(value).querySelector('iframe')

    if (!element) {
      return
    }

    return readS9eFragment(element, baseContext)
  }

  it('should read the first fragment of a helper frame', () => {
    const value =
      '<iframe src="https://s9e.github.io/iframe/2/twitter.min.html#123#theme=auto"></iframe>'

    expect(read(value)).toBe('123')
  })

  it('should return undefined for a frame on any other host', () => {
    const value =
      '<iframe src="https://evil.test/s9e.github.io/iframe/2/twitter.min.html#123"></iframe>'

    expect(read(value)).toBeUndefined()
  })

  it('should return undefined for a helper frame naming nothing', () => {
    const value = '<iframe src="https://s9e.github.io/iframe/2/twitter.min.html"></iframe>'

    expect(read(value)).toBeUndefined()
  })
})

describeForEachParser('createS9eEmbedResolver', (parseHtml) => {
  const resolver = createS9eEmbedResolver('example', (fragment) => {
    return {
      provider: 'example',
      id: fragment,
      src: `https://player.example.com/${fragment}`,
    }
  })
  const extract = resolverExtractor(parseHtml, resolver)

  it('should compose the fragment into the platform url', async () => {
    const value = html`
      <iframe
        data-s9e-mediaembed="example"
        src="https://s9e.github.io/iframe/2/example.min.html#abc123#theme=auto"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc123',
      src: 'https://player.example.com/abc123',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should use a fragment holding a dot as written', async () => {
    const value = html`
      <iframe
        data-s9e-mediaembed="example"
        src="https://s9e.github.io/iframe/2/example.min.html#abc.123"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc.123',
      src: 'https://player.example.com/abc.123',
    }

    expect(await extract(value)).toEqual(expected)
  })
})

// The helper page for Gist has no resolver behind it, so its frame stays the generic placeholder.
describeForEachParser('s9e helper frames no resolver claims', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, { parseHtmlFn: parseHtml })
  }

  it('should leave the Gist helper frame a generic placeholder', async () => {
    const value = html`
      <iframe
        data-s9e-mediaembed="gist"
        src="https://s9e.github.io/iframe/2/gist.min.html#octocat/6cad326836d38bd3a7ae"
      ></iframe>
    `
    const expected =
      '<div data-embed-src="https://s9e.github.io/iframe/2/gist.min.html#octocat/6cad326836d38bd3a7ae"></div>'

    expect(await convert(value)).toEqualHtml(expected)
  })
})

describe('atUsername', () => {
  it('should add the sigil to a bare name', () => {
    const value = 'durov'

    expect(atUsername(value)).toBe('@durov')
  })

  it('should keep a name that already carries the sigil', () => {
    const value = '@durov'

    expect(atUsername(value)).toBe('@durov')
  })

  it('should collapse a repeated leading sigil', () => {
    const value = '@@@durov'

    expect(atUsername(value)).toBe('@durov')
  })

  it('should leave a full Mastodon handle unchanged', () => {
    const value = '@Gargron@mastodon.social'

    expect(atUsername(value)).toBe('@Gargron@mastodon.social')
  })

  it('should return the bare sigil for an empty name', () => {
    const value = ''

    expect(atUsername(value)).toBe('@')
  })
})

describeForEachParser('findBareHandle', (parseHtml) => {
  const read = (value: string) => {
    const element = parseHtml(value).querySelector('blockquote')

    if (!element) {
      return
    }

    return findBareHandle(element)
  }

  it('should read the handle from a text node holding it', () => {
    const value =
      '<blockquote><div>Post by @jeremyburge</div> <div>View on Threads</div></blockquote>'

    expect(read(value)).toBe('jeremyburge')
  })

  it('should stop the handle at its own text node when the next one follows with no space', () => {
    const value = '<blockquote><div>Post by @steelydoz</div><div>View on Threads</div></blockquote>'

    expect(read(value)).toBe('steelydoz')
  })

  it('should keep an underscore in the handle', () => {
    const value = '<blockquote><div>投稿者: @hatamoto_s</div> <div>Threadsで見る</div></blockquote>'

    expect(read(value)).toBe('hatamoto_s')
  })

  it('should keep a dot in the handle', () => {
    const value =
      '<blockquote><div>Post by @angelo.stavrow</div> <div>View on Threads</div></blockquote>'

    expect(read(value)).toBe('angelo.stavrow')
  })

  it('should return undefined when no text names a handle', () => {
    const value = '<blockquote><div>View on Threads</div></blockquote>'

    expect(read(value)).toBeUndefined()
  })
})

describe('normalizeEmbedFields', () => {
  describe('params', () => {
    it('should write the per-embed params as a query string', () => {
      const value = {
        src: 'https://store.steampowered.com/widget/355060/',
        params: { l: 'german', t: 'A game' },
      }
      const expected: Record<string, string | undefined> = {
        src: 'https://store.steampowered.com/widget/355060/',
        params: 'l=german&t=A%20game',
      }

      expect(normalizeEmbedFields(value)).toEqual(expected)
    })

    it('should keep the spelling of a url the params carry', () => {
      const value = {
        src: 'https://store.steampowered.com/widget/355060/',
        params: { ref: 'https://example.com/games/@studio' },
      }
      const expected: Record<string, string | undefined> = {
        src: 'https://store.steampowered.com/widget/355060/',
        params: 'ref=https://example.com/games/@studio',
      }

      expect(normalizeEmbedFields(value)).toEqual(expected)
    })

    it('should write no params for an empty record', () => {
      const value = {
        src: 'https://store.steampowered.com/widget/355060/',
        params: {},
      }
      const expected: Record<string, string | undefined> = {
        src: 'https://store.steampowered.com/widget/355060/',
      }

      expect(normalizeEmbedFields(value)).toEqual(expected)
    })
  })

  describe('src and url passthrough', () => {
    it('should pass src and url through without changing the protocol', () => {
      const value = {
        src: 'http://embed.example/abc',
        url: 'http://page.example/x',
      }
      const expected: Record<string, string | undefined> = {
        src: 'http://embed.example/abc',
        url: 'http://page.example/x',
      }

      expect(normalizeEmbedFields(value)).toEqual(expected)
    })
  })

  describe('thumbnail and avatar passthrough', () => {
    it('should pass thumbnail and avatar through unchanged', () => {
      const value = {
        thumbnail: 'http://cdn.example/thumb.jpg',
        avatar: 'http://cdn.example/avatar.jpg',
      }
      const expected: Record<string, string | undefined> = {
        thumbnail: 'http://cdn.example/thumb.jpg',
        avatar: 'http://cdn.example/avatar.jpg',
      }

      expect(normalizeEmbedFields(value)).toEqual(expected)
    })

    it('should keep data:image thumbnails', () => {
      const value = { thumbnail: 'data:image/png;base64,iVBORw0KGgo=' }
      const expected = 'data:image/png;base64,iVBORw0KGgo='

      expect(normalizeEmbedFields(value).thumbnail).toBe(expected)
    })

    // Safety is neutralizeUnsafeUrls' job (see its tests); normalizeEmbedFields only
    // normalizes, so unsafe URLs pass through here unchanged.
    it('should pass unsafe thumbnail and avatar urls through unchanged', () => {
      expect(normalizeEmbedFields({ thumbnail: 'javascript:alert(1)' }).thumbnail).toBe(
        'javascript:alert(1)',
      )
      expect(normalizeEmbedFields({ avatar: 'data:text/html,<script>1</script>' }).avatar).toBe(
        'data:text/html,<script>1</script>',
      )
    })
  })

  describe('numeric coercion', () => {
    it('should stringify width, height and duration', () => {
      const value = {
        width: 640,
        height: 360,
        duration: 125,
      }
      const expected: Record<string, string | undefined> = {
        width: '640',
        height: '360',
        duration: '125',
      }

      expect(normalizeEmbedFields(value)).toEqual(expected)
    })

    it.todo('should drop zero width, height and duration', () => {
      // Zero is falsy in normalizeEmbedFields, so width/height/duration of 0 are
      // emitted as undefined rather than the string '0'.
    })
  })

  describe('shape', () => {
    it('should pass text fields through unchanged', () => {
      const value = {
        provider: 'youtube',
        id: 'abc',
        title: 'Title',
        description: 'Desc',
        author: 'Author',
      }
      const expected: Record<string, string | undefined> = {
        provider: 'youtube',
        id: 'abc',
        title: 'Title',
        description: 'Desc',
        author: 'Author',
      }

      expect(normalizeEmbedFields(value)).toEqual(expected)
    })

    it('should leave absent fields undefined', () => {
      const expected: Record<string, string | undefined> = {
        src: 'https://embed.example',
      }

      expect(normalizeEmbedFields({ src: 'https://embed.example' })).toEqual(expected)
    })

    it('should return fields in a stable key order', () => {
      const fields = normalizeEmbedFields({
        provider: 'p',
        id: 'i',
        src: 's',
        params: { l: 'german' },
        url: 'u',
        thumbnail: 'https://cdn.example/t.jpg',
        width: 1,
        height: 2,
        ratio: '16/9',
        ratioHeightOffset: 4,
        title: 't',
        description: 'd',
        author: 'a',
        avatar: 'https://cdn.example/a.jpg',
        publisher: 'r/example',
        date: '2026-08-09',
        duration: 3,
      })

      expect(Object.keys(fields)).toEqual([
        'provider',
        'id',
        'src',
        'params',
        'url',
        'thumbnail',
        'width',
        'height',
        'ratio',
        'ratio-height-offset',
        'title',
        'description',
        'author',
        'avatar',
        'publisher',
        'date',
        'duration',
      ])
    })
  })
})

describeForEachParser('createPlaceholder', (parseHtml) => {
  it('should create an empty div for an empty field record', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'embed', {})

    expect(element.tagName.toLowerCase()).toBe('div')
    expect(element.attributes.length).toBe(0)
    expect(element.outerHTML).toBe('<div></div>')
  })

  it('should write a data-{type}-{key} attribute for every non-empty field', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'embed', {
      provider: 'youtube',
      id: 'abc123',
      src: 'https://www.youtube.com/embed/abc123',
      width: '560',
      height: '315',
    })

    expect(element.getAttribute('data-embed-provider')).toBe('youtube')
    expect(element.getAttribute('data-embed-id')).toBe('abc123')
    expect(element.getAttribute('data-embed-src')).toBe('https://www.youtube.com/embed/abc123')
    expect(element.getAttribute('data-embed-width')).toBe('560')
    expect(element.getAttribute('data-embed-height')).toBe('315')
  })

  it('should prefix attributes with the cite type', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'cite', {
      provider: 'ghost',
      url: 'https://example.com',
      title: 'Title',
    })

    expect(element.getAttribute('data-cite-provider')).toBe('ghost')
    expect(element.getAttribute('data-cite-url')).toBe('https://example.com')
    expect(element.getAttribute('data-cite-title')).toBe('Title')
  })

  it('should skip undefined fields', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'embed', {
      provider: 'youtube',
      title: undefined,
      author: undefined,
    })

    expect(element.getAttribute('data-embed-provider')).toBe('youtube')
    expect(element.hasAttribute('data-embed-title')).toBe(false)
    expect(element.hasAttribute('data-embed-author')).toBe(false)
  })

  it('should skip empty-string fields', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'embed', {
      provider: 'youtube',
      description: '',
      author: '',
    })

    expect(element.getAttribute('data-embed-provider')).toBe('youtube')
    expect(element.hasAttribute('data-embed-description')).toBe(false)
    expect(element.hasAttribute('data-embed-author')).toBe(false)
  })

  it('should trim surrounding whitespace from string values', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'embed', {
      title: '  Video title  ',
      author: '\n Channel name \t',
    })

    expect(element.getAttribute('data-embed-title')).toBe('Video title')
    expect(element.getAttribute('data-embed-author')).toBe('Channel name')
  })

  it('should skip whitespace-only fields', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'embed', {
      provider: 'youtube',
      title: '   ',
      description: '\n\t',
    })

    expect(element.getAttribute('data-embed-provider')).toBe('youtube')
    expect(element.hasAttribute('data-embed-title')).toBe(false)
    expect(element.hasAttribute('data-embed-description')).toBe(false)
  })

  it('should write only the non-empty fields when some are absent', () => {
    const document = parseHtml('<div></div>')
    const element = createPlaceholder(document, 'cite', {
      provider: 'ghost',
      url: 'https://example.com',
      title: '',
      icon: undefined,
      thumbnail: 'https://example.com/t.jpg',
    })

    expect(element.attributes.length).toBe(3)
    expect(element.hasAttribute('data-cite-title')).toBe(false)
    expect(element.hasAttribute('data-cite-icon')).toBe(false)
    expect(element.getAttribute('data-cite-thumbnail')).toBe('https://example.com/t.jpg')
  })

  it('should preserve values containing reserved characters verbatim', () => {
    const document = parseHtml('<div></div>')
    const value = 'https://example.com/p?a=1&b="2"&c=<x>'
    const element = createPlaceholder(document, 'cite', { url: value })

    expect(element.getAttribute('data-cite-url')).toBe(value)
  })

  it('should skip falsy non-string values such as null', () => {
    const document = parseHtml('<div></div>')
    const fields: Record<string, string | undefined> = { provider: 'youtube' }
    // @ts-expect-error: This is for testing purposes.
    fields.id = null
    const element = createPlaceholder(document, 'embed', fields)

    expect(element.getAttribute('data-embed-provider')).toBe('youtube')
    expect(element.hasAttribute('data-embed-id')).toBe(false)
  })
})

describeForEachParser('createCitePlaceholder', (parseHtml) => {
  it('should write all fields and append a link labelled with the title', () => {
    const document = parseHtml('')
    const value: CiteResolverResult = {
      provider: 'ghost',
      url: 'https://example.com/post',
      title: 'Post title',
      description: 'Preview text',
      author: 'Author name',
      publisher: 'Publisher name',
      icon: 'https://example.com/favicon.ico',
      thumbnail: 'https://example.com/og-image.jpg',
    }
    const element = createCitePlaceholder(document, value)
    const expected = html`
      <div
        data-cite-provider="ghost"
        data-cite-url="https://example.com/post"
        data-cite-title="Post title"
        data-cite-description="Preview text"
        data-cite-author="Author name"
        data-cite-publisher="Publisher name"
        data-cite-icon="https://example.com/favicon.ico"
        data-cite-thumbnail="https://example.com/og-image.jpg"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  it('should trim raw field values in attributes and the link', () => {
    const document = parseHtml('')
    const value: CiteResolverResult = {
      provider: 'ghost',
      url: ' https://example.com/post ',
      title: '  Post title\n',
      description: ' Preview text ',
      author: '   ',
    }
    const element = createCitePlaceholder(document, value)
    const expected = html`
      <div
        data-cite-provider="ghost"
        data-cite-url="https://example.com/post"
        data-cite-title="Post title"
        data-cite-description="Preview text"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  it('should pass http url, icon and thumbnail through without changing the protocol', () => {
    const document = parseHtml('')
    const value: CiteResolverResult = {
      provider: 'ghost',
      url: 'http://example.com/post',
      title: 'Post title',
      icon: 'http://example.com/favicon.ico',
      thumbnail: 'http://example.com/og-image.jpg',
    }
    const element = createCitePlaceholder(document, value)
    const expected = html`
      <div
        data-cite-provider="ghost"
        data-cite-url="http://example.com/post"
        data-cite-title="Post title"
        data-cite-icon="http://example.com/favicon.ico"
        data-cite-thumbnail="http://example.com/og-image.jpg"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })

  // Safety is neutralizeUnsafeUrls' job (see its tests); the placeholder emits the
  // icon/thumbnail as-is and the later pass neutralizes any unsafe URL.
  it('should pass unsafe icon and thumbnail urls through unchanged', () => {
    const document = parseHtml('')
    const value: CiteResolverResult = {
      provider: 'ghost',
      url: 'https://example.com/post',
      title: 'Post title',
      icon: 'javascript:alert(1)',
      thumbnail: 'data:image/svg+xml;utf8,<svg/>',
    }
    const element = createCitePlaceholder(document, value)
    const expected = html`
      <div
        data-cite-provider="ghost"
        data-cite-url="https://example.com/post"
        data-cite-title="Post title"
        data-cite-icon="javascript:alert(1)"
        data-cite-thumbnail="data:image/svg+xml;utf8,<svg/>"
      ></div>
    `

    expect(element.outerHTML).toEqualHtml(expected)
  })
})

describeForEachParser('readCarrierSize', (parseHtml) => {
  const base: EmbedResolverResult = { provider: 'example', id: 'abc', src: 'https://x.test/abc' }

  const extractResult = (resolver: WidgetResolver, value: string) => {
    const element = parseHtml(value).querySelector(resolver.selector)

    if (!element) {
      return
    }

    return resolver.extract(element, baseContext)
  }

  describe('a resolver that leaves the option off', () => {
    it('should keep its own height over the box a markup carrier declares', () => {
      const resolver = createMarkupEmbedResolver('div.player', () => ({ ...base, height: 200 }))
      const value = html`
        <div
          class="player"
          width="640"
          height="360"
        ></div>
      `
      const expected: EmbedResolverResult = { ...base, height: 200 }

      expect(extractResult(resolver, value)).toEqual(expected)
    })

    it('should keep its own ratio over the box a url carrier declares', () => {
      const resolver = createUrlEmbedResolver(['x.test'], () => ({ ...base, ratio: '16/9' }))
      const value = html`
        <iframe
          src="https://x.test/abc"
          width="1080"
          height="1920"
        ></iframe>
      `
      const expected: EmbedResolverResult = { ...base, ratio: '16/9' }

      expect(extractResult(resolver, value)).toEqual(expected)
    })

    it('should keep its own ratio over a carrier sized 100% inside a wrapper', () => {
      const resolver = createMarkupEmbedResolver('div.player', () => ({ ...base, ratio: '16/9' }))
      const value = html`
        <div style="padding-bottom: 75%">
          <div
            class="player"
            style="width: 100%; height: 100%"
          ></div>
        </div>
      `
      const expected: EmbedResolverResult = { ...base, ratio: '16/9' }

      expect(extractResult(resolver, value)).toEqual(expected)
    })

    it('should state no size when it states none, whatever the carrier declares', () => {
      const resolver = createUrlEmbedResolver(['x.test'], () => base)
      const value = html`
        <iframe
          src="https://x.test/abc"
          width="640"
          height="360"
        ></iframe>
      `

      expect(extractResult(resolver, value)).toEqual(base)
    })

    it('should state no size when it states none, whatever an ancestor wrapper implies', () => {
      const resolver = createMarkupEmbedResolver('div.player', () => base)
      const value = html`
        <div style="aspect-ratio: 4/3">
          <div class="player"></div>
        </div>
      `

      expect(extractResult(resolver, value)).toEqual(base)
    })
  })

  describe('a resolver that turns the option on', () => {
    it('should take the box a markup carrier declares', () => {
      const resolver = createMarkupEmbedResolver('div.player', () => ({ ...base, height: 200 }), {
        readCarrierSize: true,
      })
      const value = html`
        <div
          class="player"
          width="640"
          height="360"
        ></div>
      `
      const expected: EmbedResolverResult = { ...base, width: 640, height: 360 }

      expect(extractResult(resolver, value)).toEqual(expected)
    })

    it('should take the box a url carrier declares', () => {
      const resolver = createUrlEmbedResolver(['x.test'], () => ({ ...base, ratio: '16/9' }), {
        readCarrierSize: true,
      })
      const value = html`
        <iframe
          src="https://x.test/abc"
          width="1080"
          height="1920"
        ></iframe>
      `
      const expected: EmbedResolverResult = { ...base, width: 1080, height: 1920 }

      expect(extractResult(resolver, value)).toEqual(expected)
    })

    it('should keep its own size where the carrier declares none', () => {
      const resolver = createUrlEmbedResolver(['x.test'], () => ({ ...base, ratio: '16/9' }), {
        readCarrierSize: true,
      })
      const value = '<iframe src="https://x.test/abc"></iframe>'
      const expected: EmbedResolverResult = { ...base, ratio: '16/9' }

      expect(extractResult(resolver, value)).toEqual(expected)
    })
  })

  // A ratio and a pixel size describe different things, so a result must never end up holding
  // one of each: a resolver that infers 16/9 and a carrier that states a 400px height are
  // talking past each other. Every combination below asks the same question: can the result end
  // up holding one number from each side?
  // The order in which a size is decided, top to bottom. Each group is one tier, and a case in a
  // lower group only applies once every higher one found nothing.
  describe('what decides the size', () => {
    const withRatio: EmbedResolverResult = { ...base, ratio: '16/9' }
    const withHeight: EmbedResolverResult = { ...base, height: 300 }

    const build = (result: EmbedResolverResult, markup: string) => {
      return extractResult(
        createMarkupEmbedResolver('div.player', () => result, { readCarrierSize: true }),
        markup,
      )
    }

    // The carrier is the publisher stating the box they laid out for the player they actually
    // embedded, so what it declares on itself replaces whatever the resolver said, dimensions first
    // and a ratio of its own next. A carrier that states nothing leaves the resolver alone.
    describe('the carrier outranks the resolver', () => {
      it('should let the carrier overrule the height the resolver states', () => {
        const value = html`
          <div
            class="player"
            height="400"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, height: 400 }

        expect(build(withHeight, value)).toEqual(expected)
      })

      it('should drop the resolver ratio when the carrier states a height alone', () => {
        const value = html`
          <div
            class="player"
            height="400"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, height: 400 }

        expect(build(withRatio, value)).toEqual(expected)
      })

      it('should take the carrier pair whole when it states both', () => {
        const value = html`
          <div
            class="player"
            width="640"
            height="360"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, width: 640, height: 360 }

        expect(build(withRatio, value)).toEqual(expected)
      })

      it('should replace the pair from an inline style', () => {
        const value = html`
          <div
            class="player"
            style="height: 400px"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, height: 400 }

        expect(build(withRatio, value)).toEqual(expected)
      })

      it('should replace the pair from data-image-dimensions', () => {
        const value = html`
          <div
            class="player"
            data-image-dimensions="640x360"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, width: 640, height: 360 }

        expect(build(withRatio, value)).toEqual(expected)
      })

      // A ratio the carrier declares on itself is still the carrier speaking, so it replaces the
      // resolver's the same as a declared width or height would.
      it('should replace the ratio from one declared on the carrier itself', () => {
        const value = '<div class="player" style="aspect-ratio: 4/3"></div>'
        const expected: EmbedResolverResult = { ...base, ratio: '4/3' }

        expect(build(withRatio, value)).toEqual(expected)
      })
    })

    // Whatever the resolver stated stands when the carrier states nothing on itself. That covers
    // a measured height, a platform ratio and a corpus-typical default alike: the pipeline does
    // not tell them apart, and only the carrier itself ranks above the resolver.
    describe('the resolver outranks an ancestor', () => {
      it('should keep the resolver ratio when the carrier states nothing', () => {
        const value = '<div class="player"></div>'

        expect(build(withRatio, value)).toEqual(withRatio)
      })

      it('should keep the resolver height when the carrier states nothing', () => {
        const value = '<div class="player"></div>'

        expect(build(withHeight, value)).toEqual(withHeight)
      })

      // An ancestor's responsive wrapper says what shape the box around the player is, not what
      // shape the player is. Read at full depth this once turned a platform's own 9:16 into a
      // theme's blanket 16:9.
      it('should keep the resolver ratio over one inferred from an ancestor wrapper', () => {
        const value = html`
          <div style="padding-bottom: 50%">
            <div class="player"></div>
          </div>
        `
        const expected: EmbedResolverResult = { ...base, ratio: '16/9' }

        expect(build(withRatio, value)).toEqual(expected)
      })

      it('should keep the resolver height over a ratio inferred from an ancestor wrapper', () => {
        const value = html`
          <div style="padding-bottom: 50%">
            <div class="player"></div>
          </div>
        `

        expect(build(withHeight, value)).toEqual(withHeight)
      })
    })

    describe('a percentage carrier hands the shape to its wrapper', () => {
      it('should take the wrapper ratio over the resolver ratio', () => {
        const value = html`
          <div style="padding-bottom: 75%">
            <div
              class="player"
              style="width: 100%; height: 100%"
            ></div>
          </div>
        `
        const expected: EmbedResolverResult = { ...base, ratio: '100/75' }

        expect(build(withRatio, value)).toEqual(expected)
      })

      it('should take the wrapper ratio over the resolver height', () => {
        const value = html`
          <div style="padding-bottom: 75%">
            <div
              class="player"
              width="100%"
              height="100%"
            ></div>
          </div>
        `
        const expected: EmbedResolverResult = { ...base, ratio: '100/75' }

        expect(build(withHeight, value)).toEqual(expected)
      })

      it('should keep the carrier height when only the width is a percentage', () => {
        const value = html`
          <div style="padding-bottom: 75%">
            <div
              class="player"
              width="100%"
              height="880"
            ></div>
          </div>
        `
        const expected: EmbedResolverResult = { ...base, height: 880 }

        expect(build(withRatio, value)).toEqual(expected)
      })

      it('should keep the resolver size when a percentage carrier has no wrapper', () => {
        const value = html`
          <div
            class="player"
            style="width: 100%; height: 100%"
          ></div>
        `

        expect(build(withRatio, value)).toEqual(withRatio)
      })
    })

    // The wrapper is the weakest source, so it speaks only when nobody else did: the resolver
    // stated no size and the carrier declares nothing on itself. That is the everyday responsive
    // embed, a sizeless video iframe inside a theme's padding-bottom wrapper.
    describe('an ancestor fills in when nothing else states a size', () => {
      it('should take the wrapper ratio when the resolver states no size', () => {
        const value = html`
          <div style="padding-bottom: 56.25%">
            <div class="player"></div>
          </div>
        `
        const expected: EmbedResolverResult = { ...base, ratio: '100/56.25' }

        expect(build(base, value)).toEqual(expected)
      })

      it('should state no size when there is no wrapper either', () => {
        const value = '<div class="player"></div>'

        expect(build(base, value)).toEqual(base)
      })
    })

    // A width on its own is the one thing a carrier can state that the reader cannot draw: it lays
    // a box out from a pair, from a lone height or from a ratio, and from a width alone it lays out
    // nothing. So a carrier stating one neither takes the size slot off a resolver that stated
    // something drawable nor gets the resolver's other half to complete it, which would be 640 by
    // 300, a ratio no one stated. With nothing else claiming a size it still stands, because there
    // is then no box being traded away for it.
    describe('a lone carrier width', () => {
      it('should keep the resolver ratio the carrier width cannot replace', () => {
        const value = html`
          <div
            class="player"
            width="640"
          ></div>
        `

        expect(build(withRatio, value)).toEqual(withRatio)
      })

      it('should keep the resolver height rather than pair it with the carrier width', () => {
        const value = html`
          <div
            class="player"
            width="640"
          ></div>
        `

        expect(build(withHeight, value)).toEqual(withHeight)
      })

      it('should stand on its own when the resolver states no size', () => {
        const value = html`
          <div
            class="player"
            width="640"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, width: 640 }

        expect(build(base, value)).toEqual(expected)
      })
    })

    // AMP states an element's aspect ratio in the same two attributes a plain iframe states pixels
    // in, so a carrier declaring `16` by `9` is declaring a shape. Read as pixels it would ask a
    // reader to reserve sixteen of them.
    describe('a pair too small to be a box', () => {
      it('should read a small carrier pair as the shape it spells', () => {
        const value = html`
          <div
            class="player"
            width="16"
            height="9"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, ratio: '16/9' }

        expect(build(withHeight, value)).toEqual(expected)
      })

      it('should keep a pair above the ceiling as the box it is', () => {
        const value = html`
          <div
            class="player"
            width="100"
            height="60"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, width: 100, height: 60 }

        expect(build(withRatio, value)).toEqual(expected)
      })

      // A fixed-height bar states a real width beside a small height, and that is a box.
      it('should keep a small height beside a real width', () => {
        const value = html`
          <div
            class="player"
            width="350"
            height="30"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, width: 350, height: 30 }

        expect(build(withRatio, value)).toEqual(expected)
      })
    })

    // A size the carrier states in a form nothing can read is the same as stating none, so the
    // resolver's own pair survives intact.
    describe('a size the carrier states unreadably', () => {
      it('should keep the ratio for a fluid width and an automatic height', () => {
        const value = html`
          <div
            class="player"
            width="100%"
            height="auto"
          ></div>
        `

        expect(build(withRatio, value)).toEqual(withRatio)
      })
    })

    // A zero reserves nothing, so a carrier stating one has not claimed a size. It used to take
    // the slot from the resolver and then write nothing into it, since every write side skips a
    // falsy dimension, and the placeholder came out sizeless. Only this side needed the rule:
    // normalizeEmbedFields drops a zero before updateEmbedPlaceholder asks the same question.
    describe('a zero the carrier states as a dimension', () => {
      it('should keep the resolver ratio over a zero width', () => {
        const value = html`
          <div
            class="player"
            width="0"
          ></div>
        `

        expect(build(withRatio, value)).toEqual(withRatio)
      })

      it('should keep the resolver height over a zero pair', () => {
        const value = html`
          <div
            class="player"
            width="0"
            height="0"
          ></div>
        `

        expect(build(withHeight, value)).toEqual(withHeight)
      })

      it('should drop the zero from a pair the carrier states half of', () => {
        const value = html`
          <div
            class="player"
            width="0"
            height="360"
          ></div>
        `
        const expected: EmbedResolverResult = { ...base, height: 360 }

        expect(build(withRatio, value)).toEqual(expected)
      })
    })
  })
})

// What a carrier states about its own size, read straight rather than through the merge below it.
// `getElementDimensions` reads a 0 through so removeTrackingPixels can find a 0 by 2 image, so a
// zero reaches here and is dropped: a carrier stating one has claimed the other half and nothing
// else. Only the width half of that shows up in the merged result, since a lone height and a lone
// width are already treated differently there, so the height half is pinned at this layer or
// nowhere. Flickr and archive.org both read this answer directly.
describeForEachParser('getEmbedSize', (parseHtml) => {
  const build = (markup: string) => {
    const element = parseHtml(markup).querySelector('div.player')

    if (!element) {
      return
    }

    return getEmbedSize(element, 0)
  }

  it('should drop a zero width and keep the height the carrier states', () => {
    const value = html`
      <div
        class="player"
        width="0"
        height="360"
      ></div>
    `
    const expected = { height: 360 }

    expect(build(value)).toEqual(expected)
  })

  it('should drop a zero height and keep the width the carrier states', () => {
    const value = html`
      <div
        class="player"
        width="640"
        height="0"
      ></div>
    `
    const expected = { width: 640 }

    expect(build(value)).toEqual(expected)
  })
})

// The builders below own rules that every pass depends on: the poster that only a video may
// carry, the fields an image skips when they are blank, the two urls a placeholder drops and the
// three it keeps. Each was asserted, if at all, inside one caller's test, where it read as that
// caller's behaviour rather than as the shared contract it is.

describeForEachParser('setDimensions', (parseHtml) => {
  const build = (size: Pick<EmbedResolverResult, 'width' | 'height'>): string => {
    const element = parseHtml('').createElement('div')
    setDimensions(element, size)

    return element.outerHTML
  }

  it('should write both halves when the size states both', () => {
    const value = {
      width: 640,
      height: 360,
    }
    const expected = html`
      <div
        width="640"
        height="360"
      ></div>
    `

    expect(build(value)).toEqualHtml(expected)
  })

  // A fluid-width player states its height and nothing else, so the halves are written
  // independently and a lone one does not gain a partner.
  it('should write the height alone when the size states no width', () => {
    const value = { height: 190 }
    const expected = '<div height="190"></div>'

    expect(build(value)).toEqualHtml(expected)
  })

  it('should write the width alone when the size states no height', () => {
    const value = { width: 605 }
    const expected = '<div width="605"></div>'

    expect(build(value)).toEqualHtml(expected)
  })

  // getElementDimensions reads 0, 1 and 2 through so tracking-pixel removal can see them, so a
  // zero can reach here. It is not a box anything can reserve.
  it('should skip a zero dimension', () => {
    const value = {
      width: 0,
      height: 360,
    }
    const expected = '<div height="360"></div>'

    expect(build(value)).toEqualHtml(expected)
  })

  it('should write nothing for a size that states neither half', () => {
    const expected = '<div></div>'

    expect(build({})).toEqualHtml(expected)
  })
})

describeForEachParser('readCarrierUrl', (parseHtml) => {
  const read = (value: string) => {
    return readCarrierUrl(parseHtml(value).body.firstElementChild as Element)
  }

  it('should collapse a leading double slash in an object data path', () => {
    const value =
      '<object data="https://player.example.com//p/662741/embed?entry_id=1_abc"></object>'

    expect(read(value)).toBe('https://player.example.com/p/662741/embed?entry_id=1_abc')
  })

  it('should collapse an inner double slash in an object data path', () => {
    const value =
      '<object data="https://player.example.com/p//662741/embed?entry_id=1_abc"></object>'

    expect(read(value)).toBe('https://player.example.com/p/662741/embed?entry_id=1_abc')
  })

  it('should collapse a double slash after a route word', () => {
    const value = '<iframe src="https://www.youtube.com/embed//9J1geyFW0uY"></iframe>'

    expect(read(value)).toBe('https://www.youtube.com/embed/9J1geyFW0uY')
  })

  it('should keep a url carried in the path', () => {
    const value = '<iframe src="https://video.example.com/embed/https://example.org/clip"></iframe>'

    expect(read(value)).toBe('https://video.example.com/embed/https://example.org/clip')
  })

  it('should keep a value that is not an http url', () => {
    const value = '<iframe src="data:text/html,<a href=//example.org//clip>"></iframe>'

    expect(read(value)).toBe('data:text/html,<a href=//example.org//clip>')
  })

  it('should keep a leading double slash in a url carried in the query', () => {
    const value =
      '<iframe src="https://player.example.com/embed?url=https://example.org//clip"></iframe>'

    expect(read(value)).toBe('https://player.example.com/embed?url=https://example.org//clip')
  })

  it('should read the src of an element outside the carrier list', () => {
    const value = '<script src="https://player.example.com/p/662741/embed.js"></script>'

    expect(read(value)).toBe('https://player.example.com/p/662741/embed.js')
  })

  it('should fold an ampersand the feed escaped twice', () => {
    const value = '<iframe src="https://player.example.com/embed?id=abc&amp;amp;start=30"></iframe>'

    expect(read(value)).toBe('https://player.example.com/embed?id=abc&start=30')
  })

  it('should fold an ampersand the feed escaped three times', () => {
    const value =
      '<iframe src="https://player.example.com/embed?id=abc&amp;amp;amp;start=30"></iframe>'

    expect(read(value)).toBe('https://player.example.com/embed?id=abc&start=30')
  })

  it('should keep a query glued onto the path as written', () => {
    const value = '<iframe src="https://player.example.com/embed/abc&autoplay=1"></iframe>'

    expect(read(value)).toBe('https://player.example.com/embed/abc&autoplay=1')
  })

  it('should read the player an object without data names in its movie param', () => {
    const value = html`
      <object
        id="prezi_wfead3cfqtpa"
        classid="clsid:D27CDB6E-AE6D-11cf-96B8-444553540000"
        width="550"
        height="400"
        name="prezi_wfead3cfqtpa"
      >
        <param name="movie" value="http://prezi.com/bin/preziloader.swf">
        <param name="allowfullscreen" value="true">
      </object>
    `

    expect(read(value)).toBe('http://prezi.com/bin/preziloader.swf')
  })

  it('should read the movie param whatever case its name is spelled in', () => {
    const value = html`
      <object width="425" height="350">
        <param name="Movie" value="http://www.youtube.com/v/hG2m626N_YI">
      </object>
    `

    expect(read(value)).toBe('http://www.youtube.com/v/hG2m626N_YI')
  })

  it('should prefer the data of an object over its movie param', () => {
    const value = html`
      <object data="https://player.example.com/data.swf">
        <param name="movie" value="https://player.example.com/movie.swf">
      </object>
    `

    expect(read(value)).toBe('https://player.example.com/data.swf')
  })

  it('should read nothing from an object without data that holds text', () => {
    const value = html`
      <object width="500" height="375">
        <param name="allowfullscreen" value="true">
        <param name="movie" value="http://vimeo.com/moogaloop.swf?clip_id=77323891&force_embed=1&server=vimeo.com">
        <p><a href="http://vimeo.com/77323891">Des lapins morts sur le vieux port</a> from <a href="http://vimeo.com/user14724364">Naiel</a> on <a href="https://vimeo.com">Vimeo</a>.</p>
        <p>Des lapins morts sur le Vieux Port</p>
      </object>
    `

    expect(read(value)).toBe('')
  })
})

describe('matchUrl', () => {
  const embedlyUrl =
    'https://cdn.embedly.com/widgets/media.html?src=https%3A%2F%2Fwww.youtube.com%2Fembed%2FdQw4w9WgXcQ'
  const unwrapEmbedlyFn = createProxyUnwrapFn('cdn.embedly.com', 'src')
  const unwrapDrupalFn = createProxyUnwrapFn('example.com', 'url')

  const stripUtmSourceFn: CleanUrlFn = (url) => {
    return url.replace(utmSourceRegex, '')
  }

  const clean = (url: string, cleanUrlFn?: CleanUrlFn) => {
    const context: TransformContext = {
      ...baseContext,
      baseUrl: 'https://example.com/post',
      cleanUrlFn,
    }

    return matchUrl(url, context)
  }

  describe('happy paths', () => {
    it('should give the url cleanUrlFn unwraps an embed proxy to, with no matchUrlFn', () => {
      expect<string>(clean(embedlyUrl, unwrapEmbedlyFn)).toBe(
        'https://www.youtube.com/embed/dQw4w9WgXcQ',
      )
    })

    it('should give the url matchUrlFn unwraps an embed proxy to, ahead of cleanUrlFn', () => {
      const context: TransformContext = {
        ...baseContext,
        cleanUrlFn: stripUtmSourceFn,
        matchUrlFn: unwrapEmbedlyFn,
      }

      expect<string>(matchUrl(embedlyUrl, context)).toBe(
        'https://www.youtube.com/embed/dQw4w9WgXcQ',
      )
    })

    it('should resolve a protocol-relative url before the cleaner reads its host', () => {
      const value =
        '//cdn.embedly.com/widgets/media.html?src=https%3A%2F%2Fwww.youtube.com%2Fembed%2FdQw4w9WgXcQ'

      expect<string>(clean(value, unwrapEmbedlyFn)).toBe(
        'https://www.youtube.com/embed/dQw4w9WgXcQ',
      )
    })

    it('should resolve a site-relative url before the cleaner reads its host', () => {
      const value = '/media/oembed?url=https%3A//www.youtube.com/watch%3Fv%3DdQw4w9WgXcQ'

      expect<string>(clean(value, unwrapDrupalFn)).toBe(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      )
    })
  })

  describe('sad paths', () => {
    it('should give the url as written without a cleanUrlFn', () => {
      expect<string>(clean(embedlyUrl)).toBe(embedlyUrl)
    })

    it('should give the url as written without a context', () => {
      expect<string>(matchUrl(embedlyUrl, undefined)).toBe(embedlyUrl)
    })

    it('should give the url repaired when the cleaner keeps it', () => {
      const value = 'https://example.org/embed/123&amp;autoplay=1'
      const expected = 'https://example.org/embed/123&autoplay=1'

      expect<string>(clean(value, stripUtmSourceFn)).toBe(expected)
    })

    it('should give the url as written when a run of slashes only shows once resolved', () => {
      const value = '"//example.org/player?id=1"'

      expect<string>(clean(value, stripUtmSourceFn)).toBe(value)
    })
  })

  describe('edge cases', () => {
    it('should keep a bare id when the matcher rewrites the page url', () => {
      const value = 'podigee'
      const context: TransformContext = {
        ...baseContext,
        baseUrl: 'https://www.example.com/post',
        matchUrlFn: (url) => url.replace('://www.', '://'),
      }

      expect<string>(matchUrl(value, context)).toBe(value)
    })

    it('should call the cleaner once for a url read twice', () => {
      const context: TransformContext = { ...baseContext, cleanUrlFn: mock(unwrapEmbedlyFn) }

      matchUrl(embedlyUrl, context)
      matchUrl(embedlyUrl, context)

      expect(context.cleanUrlFn).toHaveBeenCalledTimes(1)
    })

    it('should clean a second url apart from the first', () => {
      const context: TransformContext = { ...baseContext, cleanUrlFn: unwrapEmbedlyFn }
      const rewritten =
        'https://cdn.embedly.com/widgets/media.html?src=https%3A%2F%2Fwww.youtube.com%2Fembed%2FM7lc1UVf-VE'

      matchUrl(embedlyUrl, context)

      expect<string>(matchUrl(rewritten, context)).toBe('https://www.youtube.com/embed/M7lc1UVf-VE')
    })
  })
})

describe('parseWrittenUrlOnHosts', () => {
  it('should read a url on the hosts as written', () => {
    const value = 'https://forms.example.com/1?name=ann'
    const matched = getUrlHooks({
      ...baseContext,
      matchUrlFn: () => 'https://forms.example.com/1',
    }).matchUrl(value)
    const parsed = parseWrittenUrlOnHosts(value, matched, 'example.com')

    expect(parsed?.href).toBe(value)
  })

  it('should read a wrapped url as the matcher opens it', () => {
    const value = 'https://redirect.example.org/?u=https://forms.example.com/1'
    const matched = getUrlHooks({
      ...baseContext,
      matchUrlFn: createProxyUnwrapFn('redirect.example.org', 'u'),
    }).matchUrl(value)
    const parsed = parseWrittenUrlOnHosts(value, matched, 'example.com')
    const expected = 'https://forms.example.com/1'

    expect(parsed?.href).toBe(expected)
  })
})

describe('getNestedBaseUrl', () => {
  const context: TransformContext = { ...baseContext, baseUrl: 'https://example.com/post' }

  it('should give the host the outer url sits on', () => {
    const value = new URL('https://player.example.org/embed?file=/episode.mp3')
    const expected = 'https://player.example.org'

    expect(getNestedBaseUrl(value, context)).toBe(expected)
  })

  it('should give the page url when the outer url names no host', () => {
    const value = new URL('/embed?file=/episode.mp3', placeholderBaseUrl)
    const expected = 'https://example.com/post'

    expect(getNestedBaseUrl(value, context)).toBe(expected)
  })
})

describe('matchNestedUrl', () => {
  const outer = new URL('https://player.example.org/embed')

  it('should resolve a relative url against the outer host', () => {
    const value = '/episode.mp3'
    const expected = 'https://player.example.org/episode.mp3'

    expect<string | undefined>(matchNestedUrl(value, outer, baseContext)).toBe(expected)
  })

  it('should read a host written with no scheme as a host', () => {
    const value = 'www.example.com/episode.mp3'
    const expected = 'https://www.example.com/episode.mp3'

    expect<string | undefined>(matchNestedUrl(value, outer, baseContext)).toBe(expected)
  })

  it('should give the url matchUrlFn unwraps', () => {
    const value = 'https://redirect.example.org/?u=https://example.com/episode.mp3'
    const context: TransformContext = {
      ...baseContext,
      matchUrlFn: createProxyUnwrapFn('redirect.example.org', 'u'),
    }
    const expected = 'https://example.com/episode.mp3'

    expect<string | undefined>(matchNestedUrl(value, outer, context)).toBe(expected)
  })

  it('should return undefined when the outer url names none', () => {
    expect(matchNestedUrl(undefined, outer, baseContext)).toBeUndefined()
  })
})

describe('resolveNestedUrl', () => {
  const outer = new URL('https://player.example.org/embed')

  it('should resolve a relative url against the outer host', () => {
    const value = '/episode.mp3'
    const expected = 'https://player.example.org/episode.mp3'

    expect(resolveNestedUrl(value, outer, baseContext)).toBe(expected)
  })

  it('should read a host written with no scheme as a host', () => {
    const value = 'www.example.com/episode.mp3'
    const expected = 'https://www.example.com/episode.mp3'

    expect(resolveNestedUrl(value, outer, baseContext)).toBe(expected)
  })

  it('should keep a whole url as written', () => {
    const value = 'https://redirect.example.org/?u=https://example.com/episode.mp3'
    const context: TransformContext = {
      ...baseContext,
      matchUrlFn: createProxyUnwrapFn('redirect.example.org', 'u'),
    }

    expect(resolveNestedUrl(value, outer, context)).toBe(value)
  })

  it('should return undefined when the outer url names none', () => {
    expect(resolveNestedUrl(undefined, outer, baseContext)).toBeUndefined()
  })
})

describeForEachParser('carrier urls matched at read time', (parseHtml) => {
  const unwrapEmbedlyFn = createProxyUnwrapFn('cdn.embedly.com', 'src')

  const stripUtmSourceFn: CleanUrlFn = (url) => {
    return url.replace(utmSourceRegex, '')
  }

  const convert = (value: string, cleanUrlFn: CleanUrlFn): Promise<string> => {
    return tidyContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.com/post',
      cleanUrlFn,
    })
  }

  it('should hand the resolvers the player the cleaner unwraps, with the wrapper poster', async () => {
    const value = html`
      <iframe
        src="https://cdn.embedly.com/widgets/media.html?src=https%3A%2F%2Fwww.youtube.com%2Fembed%2FdQw4w9WgXcQ&image=https%3A%2F%2Fi.ytimg.com%2Fvi%2FdQw4w9WgXcQ%2Fhqdefault.jpg"
      ></iframe>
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

    expect(await convert(value, unwrapEmbedlyFn)).toEqualHtml(expected)
  })

  it('should give a frame no resolver claims the src its publisher wrote', async () => {
    const value =
      '<iframe src="https://example.org/embed/123&amp;autoplay=1&amp;utm_source=feed"></iframe>'
    const expected = '<div data-embed-src="https://example.org/embed/123&amp;autoplay=1"></div>'

    expect(await convert(value, stripUtmSourceFn)).toEqualHtml(expected)
  })
})

describeForEachParser('embedCarrierSelector', (parseHtml) => {
  const match = (value: string) => {
    return Array.from(parseHtml(value).querySelectorAll(embedCarrierSelector), (element) => {
      return element.localName
    })
  }

  it('should match an object without data that holds only its params', () => {
    const value = html`
      <object
        id="prezi_vkvslwzxtkzr"
        name="prezi_vkvslwzxtkzr"
        classid="clsid:D27CDB6E-AE6D-11cf-96B8-444553540000"
        width="550"
        height="400"
      >
        <param name="movie" value="http://prezi.com/bin/preziloader.swf">
        <param name="flashvars" value="prezi_id=vkvslwzxtkzr&amp;lock_to_path=0">
      </object>
    `

    expect(match(value)).toEqual(['object'])
  })

  it('should leave an object without data that holds an embed to the embed', () => {
    const value = html`
      <object width="440" height="325">
        <param name="movie" value="http://prezi.com/bin/preziloader.swf">
        <embed id="preziEmbed_wfqsr9xleno5" src="http://prezi.com/bin/preziloader.swf" type="application/x-shockwave-flash">
      </object>
    `

    expect(match(value)).toEqual(['embed'])
  })

  it('should leave an object without data that holds another object to the inner one', () => {
    const value = html`
      <object classid="clsid:D27CDB6E-AE6D-11cf-96B8-444553540000" width="780" height="420">
        <param name="movie" value="myContent.swf">
        <object type="application/x-shockwave-flash" data="myContent.swf" width="780" height="420">
          <p>Alternative content</p>
        </object>
      </object>
    `
    const movie = parseHtml(value).querySelector(embedCarrierSelector)?.getAttribute('data')

    expect(match(value)).toEqual(['object'])
    expect(movie).toBe('myContent.swf')
  })

  it('should leave an object without data that holds an iframe to the iframe', () => {
    const value = html`
      <object height="350" width="425">
        <param name="movie" value="http://www.youtube.com/v/hG2m626N_YI">
        <param name="wmode" value="transparent">
        <iframe allowfullscreen frameborder="0" height="300" src="https://www.youtube.com/embed/1LsalZTEc7s" width="400"></iframe>
      </object>
    `

    expect(match(value)).toEqual(['iframe'])
  })

  it('should leave an object without data that holds an image as it is', () => {
    const value = html`
      <object height="355" width="425">
        <param name="movie" value="http://www.youtube.com/v/srhI7Iz9wPM&rel=1">
        <param name="wmode" value="transparent">
        <center><a href="http://www.dogswithblogs.com.au/stormysorders.htm"><img src="http://www.dogswithblogs.com.au/obbhbutton.png"></a></center>
      </object>
    `

    expect(match(value)).toHaveLength(0)
  })
})

describeForEachParser('objects naming their player in a movie param', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, { parseHtmlFn: parseHtml, baseUrl: 'https://example.com/post' })
  }

  it('should resolve a protocol-relative movie param', async () => {
    const value = html`
      <object width="420" height="315">
        <param name="movie" value="//www.youtube.com/v/oq4-7rK3dUM?version=3&hl=en_US">
        <param name="allowFullScreen" value="true">
        <param name="allowscriptaccess" value="always">
      </object>
    `
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="oq4-7rK3dUM"
        data-embed-src="https://www.youtube.com/embed/oq4-7rK3dUM"
        data-embed-url="https://www.youtube.com/watch?v=oq4-7rK3dUM"
        data-embed-thumbnail="https://i.ytimg.com/vi/oq4-7rK3dUM/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should keep an object holding text as written', async () => {
    const value = html`
      <object width="500" height="375">
        <param name="allowfullscreen" value="true">
        <param name="movie" value="http://vimeo.com/moogaloop.swf?clip_id=77323891&force_embed=1&server=vimeo.com">
        <p><a href="http://vimeo.com/77323891">Des lapins morts sur le vieux port</a> from <a href="http://vimeo.com/user14724364">Naiel</a> on <a href="https://vimeo.com">Vimeo</a>.</p>
        <p>Des lapins morts sur le Vieux Port</p>
      </object>
    `

    expect(await convert(value)).toEqualHtml(value)
  })

  // A forum editor wrote its own player into a broken movie param. The player resolves first,
  // and the object does not replace it.
  it('should keep the placeholder of a player the object holds', async () => {
    const value = html`
      <object width="425" height="350"><param name="movie" value="
      </p>
      <div class=" ipsEmbeddedVideo"><div><iframe width="459" height="344" frameborder="0" allowfullscreen data-embed-src="https://www.youtube.com/embed/6f8EQNVxxbw?feature=oembed"></iframe></div></object>
    `
    const placeholders = parseHtml(await convert(value)).querySelectorAll('[data-embed-provider]')
    const ids = Array.from(placeholders, (element) => element.getAttribute('data-embed-id'))

    expect(ids).toEqual(['6f8EQNVxxbw'])
  })

  it('should leave the object around a placeholder as it is on a second pass', async () => {
    const value = html`
      <object width="425" height="350"><param name="movie" value="
      </p>
      <div class=" ipsEmbeddedVideo"><div><iframe width="459" height="344" frameborder="0" allowfullscreen data-embed-src="https://www.youtube.com/embed/6f8EQNVxxbw?feature=oembed"></iframe></div></object>
    `
    const once = await convert(value)
    const twice = await convert(once)

    expect(twice).toEqualHtml(once)
  })
})

describeForEachParser('createUrlEmbedResolver', (parseHtml) => {
  const resolver = createUrlEmbedResolver(['x.test'], (url) => {
    return { provider: 'example', id: 'abc', src: url.href }
  })

  const extract = (value: string) => {
    return resolver.extract(parseHtml(value).body.firstElementChild as Element, baseContext)
  }

  it('should hand the resolver a query glued onto the path as a query', () => {
    const value = '<iframe src="https://x.test/embed/abc&autoplay=1"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
      src: 'https://x.test/embed/abc?autoplay=1',
    }

    expect(extract(value)).toEqual(expected)
  })

  it('should ignore a path template its script never filled', () => {
    const value = '<iframe src="https://x.test/embed/$1"></iframe>'

    expect(extract(value)).toBeUndefined()
  })

  it('should ignore a query template its script never filled', () => {
    const value = '<iframe src="https://x.test/player.html?vid=$1&autoplay=1"></iframe>'

    expect(extract(value)).toBeUndefined()
  })

  it('should read an id that only opens with a dollar sign and digits', () => {
    const value = '<iframe src="https://x.test/embed/$1993$0$3441"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
      src: 'https://x.test/embed/$1993$0$3441',
    }

    expect(extract(value)).toEqual(expected)
  })

  it('should hand the resolver the whitespace in place of an ampersand as one', () => {
    const value = '<iframe src="https://x.test/embed/abc?h=04acf91ce2 portrait=0"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
      src: 'https://x.test/embed/abc?h=04acf91ce2&portrait=0',
    }

    expect(extract(value)).toEqual(expected)
  })

  it('should hand the resolver a question mark inside a value as a separator', () => {
    const value = '<iframe src="https://x.test/embed/abc?list=PL1?autoplay=1"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
      src: 'https://x.test/embed/abc?list=PL1&autoplay=1',
    }

    expect(extract(value)).toEqual(expected)
  })

  it('should read a carrier on a subdomain of its hosts', () => {
    const value = '<iframe src="https://cdn.x.test/embed/abc"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
      src: 'https://cdn.x.test/embed/abc',
    }

    expect(extract(value)).toEqual(expected)
  })

  describe('with exact hosts', () => {
    const exactResolver = createUrlEmbedResolver(
      ['x.test'],
      (url) => {
        return { provider: 'example', id: 'abc', src: url.href }
      },
      { isOnHost: isHostOf },
    )

    const extractExact = (value: string) => {
      return exactResolver.extract(parseHtml(value).body.firstElementChild as Element, baseContext)
    }

    it('should read a carrier on one of its hosts', () => {
      const value = '<iframe src="https://x.test/embed/abc"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'example',
        id: 'abc',
        src: 'https://x.test/embed/abc',
      }

      expect(extractExact(value)).toEqual(expected)
    })

    it('should ignore a carrier on a subdomain of its hosts', () => {
      const value = '<iframe src="https://cdn.x.test/embed/abc"></iframe>'

      expect(extractExact(value)).toBeUndefined()
    })
  })
})

describeForEachParser('resolveEmbedProbe', (parseHtml) => {
  const embedResolver: WidgetResolver = {
    step: 'block',
    kind: 'embed',
    selector: 'iframe[src*="player.example"]',
    extract: () => ({ provider: 'example', id: 'abc' }),
  }

  it('should answer the embed a matching resolver makes of the probe', async () => {
    const value = createIframe(parseHtml(''), 'https://player.example/abc')
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
    }

    expect(await resolveEmbedProbe(value, [embedResolver], baseContext)).toEqual(expected)
  })

  it('should skip a resolver whose selector the probe does not match', async () => {
    const scriptResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'script[src]',
      extract: () => ({ provider: 'script' }),
    }
    const value = createIframe(parseHtml(''), 'https://player.example/abc')
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
    }

    expect(await resolveEmbedProbe(value, [scriptResolver, embedResolver], baseContext)).toEqual(
      expected,
    )
  })

  it('should skip a media result for a later embed', async () => {
    const mediaResolver: WidgetResolver = {
      step: 'block',
      kind: 'media',
      selector: 'iframe',
      extract: () => ({ tag: 'video', src: 'https://player.example/abc.mp4' }),
    }
    const value = createIframe(parseHtml(''), 'https://player.example/abc')
    const expected: EmbedResolverResult = {
      provider: 'example',
      id: 'abc',
    }

    expect(await resolveEmbedProbe(value, [mediaResolver, embedResolver], baseContext)).toEqual(
      expected,
    )
  })
})

describeForEachParser('readWrittenCarrierUrl', (parseHtml) => {
  it('should give the carrier as written over the matched url', () => {
    const value =
      '<iframe src="https://proxy.example.org/?url=https://player.example.com/v/1"></iframe>'
    const element = parseHtml(value).body.firstElementChild as Element
    const matched = new URL('https://player.example.com/v/1')

    expect(readWrittenCarrierUrl(matched, element)).toBe(
      'https://proxy.example.org/?url=https://player.example.com/v/1',
    )
  })

  it('should give the url as given without a carrier', () => {
    const composed = new URL('https://player.example.com/v/1')

    expect(readWrittenCarrierUrl(composed, undefined)).toBe('https://player.example.com/v/1')
  })
})

describe('toPlayerKey', () => {
  it('should key an embed by its provider and id', () => {
    expect(toPlayerKey({ provider: 'example', id: 'abc' })).toBe('example/abc')
  })

  it('should answer nothing for an embed without an id', () => {
    expect(toPlayerKey({ provider: 'example' })).toBeUndefined()
  })

  it('should answer nothing without an embed', () => {
    expect(toPlayerKey(undefined)).toBeUndefined()
  })
})

describeForEachParser('readPlayer', (parseHtml) => {
  const embedResolver: WidgetResolver = {
    step: 'block',
    kind: 'embed',
    selector: 'iframe[src*="player.example"]',
    extract: () => ({ provider: 'example', id: 'abc' }),
  }

  it('should key the player a resolver reads off the frame', async () => {
    const value = createIframe(parseHtml(''), 'https://player.example/abc')

    expect(await readPlayer(value, [embedResolver], baseContext)).toBe('example/abc')
  })

  it('should answer nothing for a frame no resolver claims', async () => {
    const value = createIframe(parseHtml(''), 'https://other.example/abc')

    expect(await readPlayer(value, [embedResolver], baseContext)).toBeUndefined()
  })

  it('should leave the frame and its companion markup in place', async () => {
    const document = parseHtml(
      '<div><iframe src="https://player.example/abc"></iframe><p>Caption</p></div>',
    )
    const removingResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="player.example"]',
      extract: (element) => {
        element.nextElementSibling?.remove()
        element.remove()

        return { provider: 'example', id: 'abc' }
      },
    }
    const frame = document.querySelector('iframe') as Element
    const expected = '<div><iframe src="https://player.example/abc"></iframe><p>Caption</p></div>'

    expect(await readPlayer(frame, [removingResolver], baseContext)).toBe('example/abc')
    expect(document.body.innerHTML).toEqualHtml(expected)
  })
})

describeForEachParser('createIframe', (parseHtml) => {
  // Eleven rebuild transforms mint their player through this, and each adds its own title, size,
  // shape or poster afterwards. Anything extra here would land on all of them at once.
  it('should carry nothing but the src', () => {
    const value = 'https://player.example/embed/abc'
    const expected = '<iframe src="https://player.example/embed/abc"></iframe>'

    expect(createIframe(parseHtml(''), value).outerHTML).toEqualHtml(expected)
  })

  it('should keep the src exactly as it was handed over', () => {
    const value = 'https://player.example/embed/abc?start=30&rel=0'
    const expected = '<iframe src="https://player.example/embed/abc?start=30&rel=0"></iframe>'

    expect(createIframe(parseHtml(''), value).outerHTML).toEqualHtml(expected)
  })
})

describeForEachParser('createMediaElement', (parseHtml) => {
  const build = (result: MediaResolverResult): string => {
    return createMediaElement(parseHtml(''), result).outerHTML
  }

  it('should mint a video with every field it accepts', () => {
    const value: MediaResolverResult = {
      tag: 'video',
      src: 'https://cdn.example.com/clip.mp4',
      poster: 'https://cdn.example.com/clip.jpg',
      width: 640,
      height: 360,
    }
    const expected = html`
      <video
        src="https://cdn.example.com/clip.mp4"
        controls
        poster="https://cdn.example.com/clip.jpg"
        width="640"
        height="360"
      ></video>
    `

    expect(build(value)).toEqualHtml(expected)
  })

  it('should mint a video from src alone', () => {
    const value: MediaResolverResult = {
      tag: 'video',
      src: 'https://cdn.example.com/clip.mp4',
    }
    const expected = '<video src="https://cdn.example.com/clip.mp4" controls></video>'

    expect(build(value)).toEqualHtml(expected)
  })

  it('should mint an audio from src alone', () => {
    const value: MediaResolverResult = {
      tag: 'audio',
      src: 'https://cdn.example.com/episode.mp3',
    }
    const expected = '<audio src="https://cdn.example.com/episode.mp3" controls></audio>'

    expect(build(value)).toEqualHtml(expected)
  })

  // Neither poster nor the dimensions are valid on <audio>, so a resolver stating them describes
  // something the element cannot render.
  it('should skip a poster on an audio', () => {
    const value: MediaResolverResult = {
      tag: 'audio',
      src: 'https://cdn.example.com/episode.mp3',
      poster: 'https://cdn.example.com/cover.jpg',
    }
    const expected = '<audio src="https://cdn.example.com/episode.mp3" controls></audio>'

    expect(build(value)).toEqualHtml(expected)
  })

  it('should skip the dimensions on an audio', () => {
    const value: MediaResolverResult = {
      tag: 'audio',
      src: 'https://cdn.example.com/episode.mp3',
      width: 480,
      height: 270,
    }
    const expected = '<audio src="https://cdn.example.com/episode.mp3" controls></audio>'

    expect(build(value)).toEqualHtml(expected)
  })
})

describeForEachParser('createImage', (parseHtml) => {
  const build = (fields: Parameters<typeof createImage>[1]): string => {
    return createImage(parseHtml(''), fields).outerHTML
  }

  it('should write every field it accepts', () => {
    const value = {
      src: 'https://cdn.example.com/photo.jpg',
      srcset: 'https://cdn.example.com/photo-2x.jpg 2x',
      alt: 'A photo',
      width: 800,
      height: 600,
    }
    const expected = html`
      <img
        src="https://cdn.example.com/photo.jpg"
        srcset="https://cdn.example.com/photo-2x.jpg 2x"
        alt="A photo"
        width="800"
        height="600"
      />
    `

    expect(build(value)).toEqualHtml(expected)
  })

  it('should mint an image from src alone', () => {
    const value = { src: 'https://cdn.example.com/photo.jpg' }
    const expected = '<img src="https://cdn.example.com/photo.jpg" />'

    expect(build(value)).toEqualHtml(expected)
  })

  // An empty alt claims the image is decorative, which is a different statement from stating
  // nothing, and it is not what a caller passing through a missing title meant to say.
  it('should skip an empty srcset and an empty alt', () => {
    const value = {
      src: 'https://cdn.example.com/photo.jpg',
      srcset: '',
      alt: '',
    }
    const expected = '<img src="https://cdn.example.com/photo.jpg" />'

    expect(build(value)).toEqualHtml(expected)
  })
})

describeForEachParser('createCaptionedFigure', (parseHtml) => {
  it('should hang the caption in a figcaption after the element', () => {
    const document = parseHtml('')
    const image = createImage(document, { src: 'https://cdn.example.com/photo.jpg' })
    const figure = createCaptionedFigure(document, image, 'The harbour at dawn.')
    const expected = html`
      <figure>
        <img src="https://cdn.example.com/photo.jpg" />
        <figcaption>The harbour at dawn.</figcaption>
      </figure>
    `

    expect(figure.outerHTML).toEqualHtml(expected)
  })

  it('should write markup in the caption as text', () => {
    const document = parseHtml('')
    const image = createImage(document, { src: 'https://cdn.example.com/photo.jpg' })
    const figure = createCaptionedFigure(document, image, '<b>Bold</b>')
    const expected = html`
      <figure>
        <img src="https://cdn.example.com/photo.jpg" />
        <figcaption>&lt;b&gt;Bold&lt;/b&gt;</figcaption>
      </figure>
    `

    expect(figure.outerHTML).toEqualHtml(expected)
  })

  it('should move caption nodes into the figcaption with their markup', () => {
    const document = parseHtml('<p>Shot by <a href="https://example.com/">Ana</a></p>')
    const cell = document.querySelector('p')
    const image = createImage(document, { src: 'https://cdn.example.com/photo.jpg' })
    const figure = createCaptionedFigure(document, image, [...(cell?.childNodes ?? [])])
    const expected = html`
      <figure>
        <img src="https://cdn.example.com/photo.jpg" />
        <figcaption>Shot by <a href="https://example.com/">Ana</a></figcaption>
      </figure>
    `

    expect(figure.outerHTML).toEqualHtml(expected)
    expect(cell?.childNodes.length).toBe(0)
  })
})

describeForEachParser('createLinkedImage', (parseHtml) => {
  const build = (fields: Parameters<typeof createLinkedImage>[1]): string => {
    return createLinkedImage(parseHtml(''), fields).outerHTML
  }

  // The platform's static render goes inline where a reader sees it at once, and the interactive
  // version stays one click away on the platform's own page.
  it('should wrap the image in an anchor to the platform page', () => {
    const value = {
      href: 'https://charts.example.com/AbC12/',
      src: 'https://charts.example.com/AbC12/full.png',
    }
    const expected = html`
      <a href="https://charts.example.com/AbC12/">
        <img src="https://charts.example.com/AbC12/full.png" />
      </a>
    `

    expect(build(value)).toEqualHtml(expected)
  })

  it('should pass every image field through to the image', () => {
    const value = {
      href: 'https://charts.example.com/AbC12/',
      src: 'https://charts.example.com/AbC12/full.png',
      alt: 'Unemployment by region',
      width: 600,
      height: 400,
    }
    const expected = html`
      <a href="https://charts.example.com/AbC12/">
        <img
          src="https://charts.example.com/AbC12/full.png"
          alt="Unemployment by region"
          width="600"
          height="400"
        />
      </a>
    `

    expect(build(value)).toEqualHtml(expected)
  })
})

describe('prepareEmbedMetadata', () => {
  const baseUrl = 'https://blog.example.com/post'
  const cleaning: TransformContext = {
    ...baseContext,
    fieldCleaners: [
      { provider: 'example', field: 'title', drop: playerLabelRegex },
      { provider: 'example', field: 'title', drop: 'Untitled' },
      { provider: 'example', field: 'title', strip: 'Example: ' },
      { provider: 'example', field: 'description', drop: typeLabelRegex },
    ],
  }

  it('should drop a title a cleaner names as the player label', () => {
    const value: Partial<EmbedResolverResult> = { provider: 'example', title: 'Example Player' }
    const expected: Partial<EmbedResolverResult> = { provider: 'example' }

    expect(prepareEmbedMetadata(value, cleaning)).toEqual(expected)
  })

  it('should drop a title a cleaner names as a string, whatever its case', () => {
    const value: Partial<EmbedResolverResult> = { provider: 'example', title: 'UNTITLED' }
    const expected: Partial<EmbedResolverResult> = { provider: 'example' }

    expect(prepareEmbedMetadata(value, cleaning)).toEqual(expected)
  })

  it('should strip the prefix a cleaner names and keep the rest as written', () => {
    const value: Partial<EmbedResolverResult> = { provider: 'example', title: 'example: Name' }
    const expected: Partial<EmbedResolverResult> = { provider: 'example', title: 'Name' }

    expect(prepareEmbedMetadata(value, cleaning)).toEqual(expected)
  })

  it('should drop a title the strip empties', () => {
    const value: Partial<EmbedResolverResult> = { provider: 'example', title: 'Example: ' }
    const expected: Partial<EmbedResolverResult> = { provider: 'example' }

    expect(prepareEmbedMetadata(value, cleaning)).toEqual(expected)
  })

  it('should clean the description on its own entry', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      title: 'Name',
      description: 'Video',
    }
    const expected: Partial<EmbedResolverResult> = { provider: 'example', title: 'Name' }

    expect(prepareEmbedMetadata(value, cleaning)).toEqual(expected)
  })

  it('should leave another provider alone', () => {
    const value: Partial<EmbedResolverResult> = { provider: 'other', title: 'Example Player' }

    expect(prepareEmbedMetadata(value, cleaning)).toEqual(value)
  })

  it('should resolve every url it carries against the base', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: '/embed/abc',
      url: '/watch/abc',
      thumbnail: '/thumbs/abc.jpg',
      avatar: '/avatars/abc.jpg',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: 'https://blog.example.com/embed/abc',
      url: 'https://blog.example.com/watch/abc',
      thumbnail: 'https://blog.example.com/thumbs/abc.jpg',
      avatar: 'https://blog.example.com/avatars/abc.jpg',
    }

    expect(prepareEmbedMetadata(value, { ...baseContext, baseUrl })).toEqual(expected)
  })

  it('should pass the fields it does not touch through unchanged', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      id: 'abc',
      title: 'Video title',
      duration: 125,
      ratio: '16/9',
    }

    expect(prepareEmbedMetadata(value, baseContext)).toEqual(value)
  })

  // Both are urls the reader acts on, one by loading it and one by following it, and written
  // unresolved either points at a path on the reader's own origin.
  it('should drop a src that will not resolve', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: '/embed/abc',
      title: 'Video title',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      title: 'Video title',
    }

    expect(prepareEmbedMetadata(value, baseContext)).toEqual(expected)
  })

  it('should drop a canonical url that will not resolve', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: 'https://player.example/embed/abc',
      url: '/watch/abc',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: 'https://player.example/embed/abc',
    }

    expect(prepareEmbedMetadata(value, baseContext)).toEqual(expected)
  })

  // Both decorate an element that renders regardless, so a picture that fails to load beats no
  // element at all.
  it('should keep a thumbnail and an avatar that will not resolve', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      thumbnail: '/thumbs/abc.jpg',
      avatar: '/avatars/abc.jpg',
    }

    expect(prepareEmbedMetadata(value, baseContext)).toEqual(value)
  })

  it('should clean the canonical url once it resolves', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      url: 'https://blog.example.com/watch/abc?utm_source=feed',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      url: 'https://blog.example.com/watch/abc',
    }
    const context = {
      ...baseContext,
      cleanUrlFn: (url: string) => url.split('?')[0] ?? url,
    }

    expect(prepareEmbedMetadata(value, context)).toEqual(expected)
  })

  it('should clean the src with the provided cleanUrlFn', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: 'https://player.example/embed/abc?start=30&utm_source=feed',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: 'https://player.example/embed/abc?start=30',
    }
    const context = {
      ...baseContext,
      cleanUrlFn: (url: string) => url.replace(utmParamRegex, ''),
    }

    expect(prepareEmbedMetadata(value, context)).toEqual(expected)
  })

  it('should clean the thumbnail with the provided cleanUrlFn', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      thumbnail: 'https://cdn.example.com/thumbs/abc.png?time=2017&utm_source=feed',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      thumbnail: 'https://cdn.example.com/thumbs/abc.png?time=2017',
    }
    const context = {
      ...baseContext,
      cleanUrlFn: (url: string) => url.replace(utmParamRegex, ''),
    }

    expect(prepareEmbedMetadata(value, context)).toEqual(expected)
  })

  it('should clean the avatar with the provided cleanUrlFn', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      avatar: 'https://cdn.example.com/avatars/jane.png?size=96&utm_source=feed',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      avatar: 'https://cdn.example.com/avatars/jane.png?size=96',
    }
    const context = {
      ...baseContext,
      cleanUrlFn: (url: string) => url.replace(utmParamRegex, ''),
    }

    expect(prepareEmbedMetadata(value, context)).toEqual(expected)
  })

  it('should keep the src as written when no cleaner is given', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      src: 'https://player.example/embed/abc?start=30&utm_source=feed',
    }
    const context = { ...baseContext }

    expect(prepareEmbedMetadata(value, context)).toEqual(value)
  })

  it('should drop the url when the cleaner answers with nothing', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      url: 'https://blog.example.com/watch/abc',
    }
    const expected: Partial<EmbedResolverResult> = { provider: 'example' }
    const context = {
      ...baseContext,
      cleanUrlFn: () => '',
    }

    expect(prepareEmbedMetadata(value, context)).toEqual(expected)
  })

  it('should hand the date to the parser', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      date: '3 March 2026',
    }
    const expected: Partial<EmbedResolverResult> = {
      provider: 'example',
      date: '2026-03-03T00:00:00.000Z',
    }
    const context = {
      ...baseContext,
      parseDateFn: () => '2026-03-03T00:00:00.000Z',
    }

    expect(prepareEmbedMetadata(value, context)).toEqual(expected)
  })

  // A card's date is whatever string the site chose to display, so what the parser cannot read is
  // kept verbatim rather than dropped.
  it('should keep a date the parser rejects', () => {
    const value: Partial<EmbedResolverResult> = {
      provider: 'example',
      date: 'last Tuesday',
    }
    const context = {
      ...baseContext,
      parseDateFn: () => undefined,
    }

    expect(prepareEmbedMetadata(value, context)).toEqual(value)
  })
})

describe('prepareCiteMetadata', () => {
  const baseUrl = 'https://blog.example.com/post'

  it('should drop a title a cleaner names as the card label', () => {
    const cleaning: TransformContext = {
      ...baseContext,
      fieldCleaners: [{ provider: 'example', field: 'title', drop: 'Example Card' }],
    }
    const value: Partial<CiteResolverResult> = { provider: 'example', title: 'Example Card' }
    const expected: Partial<CiteResolverResult> = { provider: 'example' }

    expect(prepareCiteMetadata(value, cleaning)).toEqual(expected)
  })

  it('should resolve every url it carries against the base', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      url: '/article',
      icon: '/favicon.ico',
      thumbnail: '/thumbs/article.jpg',
    }
    const expected: Partial<CiteResolverResult> = {
      provider: 'example',
      url: 'https://blog.example.com/article',
      icon: 'https://blog.example.com/favicon.ico',
      thumbnail: 'https://blog.example.com/thumbs/article.jpg',
    }

    expect(prepareCiteMetadata(value, { ...baseContext, baseUrl })).toEqual(expected)
  })

  it('should pass the fields it does not touch through unchanged', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      title: 'Article title',
      description: 'What the article says',
      kind: 'bookmark',
    }

    expect(prepareCiteMetadata(value, baseContext)).toEqual(value)
  })

  // Unlike an embed's, which is dropped: a cite is mostly text, so a card with a dead link still
  // reads as the title, description and image it carries.
  it('should keep a canonical url that will not resolve', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      url: '/article',
      title: 'Article title',
    }

    expect(prepareCiteMetadata(value, baseContext)).toEqual(value)
  })

  // cleanAnchorUrls runs earlier, so a resolver reading its url from an anchor href arrives with
  // it already cleaned. The ones reading an attribute or a JSON blob never pass through it, and
  // neither does an enricher's payload.
  it('should clean the url once it resolves', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      url: 'https://blog.example.com/article?utm_source=feed',
    }
    const expected: Partial<CiteResolverResult> = {
      provider: 'example',
      url: 'https://blog.example.com/article',
    }
    const context = {
      ...baseContext,
      cleanUrlFn: (url: string) => url.split('?')[0] ?? url,
    }

    expect(prepareCiteMetadata(value, context)).toEqual(expected)
  })

  it('should clean the icon once it resolves', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      icon: 'https://blog.example.com/favicon.png?v=2&utm_source=feed',
    }
    const expected: Partial<CiteResolverResult> = {
      provider: 'example',
      icon: 'https://blog.example.com/favicon.png?v=2',
    }
    const context = {
      ...baseContext,
      cleanUrlFn: (url: string) => url.replace(utmParamRegex, ''),
    }

    expect(prepareCiteMetadata(value, context)).toEqual(expected)
  })

  it('should clean the thumbnail once it resolves', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      thumbnail: 'https://blog.example.com/thumbs/article.jpg?w=600&utm_source=feed',
    }
    const expected: Partial<CiteResolverResult> = {
      provider: 'example',
      thumbnail: 'https://blog.example.com/thumbs/article.jpg?w=600',
    }
    const context = {
      ...baseContext,
      cleanUrlFn: (url: string) => url.replace(utmParamRegex, ''),
    }

    expect(prepareCiteMetadata(value, context)).toEqual(expected)
  })

  it('should drop the url when the cleaner answers with nothing', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      url: 'https://blog.example.com/article',
    }
    const expected: Partial<CiteResolverResult> = { provider: 'example' }
    const context = {
      ...baseContext,
      cleanUrlFn: () => '',
    }

    expect(prepareCiteMetadata(value, context)).toEqual(expected)
  })

  it('should hand the date to the parser', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      date: '3 March 2026',
    }
    const expected: Partial<CiteResolverResult> = {
      provider: 'example',
      date: '2026-03-03T00:00:00.000Z',
    }
    const context = {
      ...baseContext,
      parseDateFn: () => '2026-03-03T00:00:00.000Z',
    }

    expect(prepareCiteMetadata(value, context)).toEqual(expected)
  })

  it('should not call the parser without a date', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
    }
    const context = {
      ...baseContext,
      parseDateFn: () => '2026-03-03T00:00:00.000Z',
    }

    expect(prepareCiteMetadata(value, context)).toEqual(value)
  })

  it('should keep a date the parser rejects', () => {
    const value: Partial<CiteResolverResult> = {
      provider: 'example',
      date: 'last Tuesday',
    }
    const context = {
      ...baseContext,
      parseDateFn: () => undefined,
    }

    expect(prepareCiteMetadata(value, context)).toEqual(value)
  })
})
