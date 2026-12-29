import { describe, expect, it } from 'bun:test'
import { acastEmbedResolver } from '../../embeds/acast.js'
import { archiveIframeEmbedResolver } from '../../embeds/archive.js'
import { blubrryIframeEmbedResolver } from '../../embeds/blubrry.js'
import { soundcloudEmbedResolver } from '../../embeds/soundcloud.js'
import { wikimediaEmbedResolver } from '../../embeds/wikimedia.js'
import { youtubeIframeEmbedResolver } from '../../embeds/youtube.js'
import type { Enclosure, TransformContext, WidgetResolver } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { injectEnclosures } from './injectEnclosures.js'
import { neutralizeUnsafeUrls } from './neutralizeUnsafeUrls.js'

const withResolver: TransformContext = {
  ...baseContext,
  widgetResolvers: [youtubeIframeEmbedResolver],
}

const withEnclosures = (enclosures: Array<Enclosure>): TransformContext => {
  return { ...withResolver, enclosures }
}

const refusedUrlRegex = /embed|refused/

const nonCaptionDescriptions: Array<string> = [
  'thumbnail',
  'Main image',
  'GetAssetsMediaFromRepository',
  'undefined',
  '   ',
  'somoscomarca_20260060120630_obarco_cortetrafico',
  '870x489_sans-titre',
  'harbour.JPG',
]

const shortCaptions: Array<string> = ['Madrid.', 'Ana Tijoux', '東京タワー']

describeForEachParser('injectEnclosures', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [injectEnclosures(context)])
  }

  const groupedVideos: Array<Enclosure> = [
    { url: 'https://example.com/hd.mp4', type: 'video/mp4', height: 1080, groupIndex: 0 },
    { url: 'https://example.org/sd.mp4', type: 'video/mp4', height: 480, groupIndex: 0 },
  ]

  it('should inject the best rendition of a group cleanUrlFn accepts', async () => {
    const context: TransformContext = {
      ...withEnclosures(groupedVideos),
      cleanUrlFn: (url) => (url.startsWith('https://example.com/') ? undefined : url),
    }
    const expected =
      '<video data-enclosure height="480" controls src="https://example.org/sd.mp4"></video>'

    expect(await transform('', context)).toEqualHtml(expected)
  })

  it('should inject nothing when cleanUrlFn rejects every rendition of a group', async () => {
    const context: TransformContext = {
      ...withEnclosures(groupedVideos),
      cleanUrlFn: () => undefined,
    }

    expect(await transform('', context)).toEqualHtml('')
  })

  // SoundCloud distributes a podcast as the audio file itself, named after the track, so the
  // enclosure names a player even though it is a media url. Framing the file shows nothing,
  // which is what makes claiming it without recovering the track worse than leaving it alone.
  it('should inject a soundcloud podcast enclosure as its player', async () => {
    const value = '<p>Episode notes</p>'
    const context: TransformContext = {
      ...baseContext,
      widgetResolvers: [soundcloudEmbedResolver],
      enclosures: [
        {
          url: 'https://feeds.soundcloud.com/stream/2386923495-linear-digressions-ai.mp3',
          type: 'audio/mpeg',
        },
      ],
    }
    const expected = html`
      <div
        data-enclosure=""
        data-embed-provider="soundcloud"
        data-embed-id="tracks/2386923495"
        data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/2386923495"
        data-embed-height="166"
      ></div>
      <p>Episode notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should inject a soundcloud audio enclosure naming no track as a native audio element', async () => {
    const value = '<p>Episode notes</p>'
    const context: TransformContext = {
      ...baseContext,
      widgetResolvers: [soundcloudEmbedResolver],
      enclosures: [
        { url: 'https://feeds.soundcloud.com/stream/nameless-episode.mp3', type: 'audio/mpeg' },
      ],
    }
    const expected = html`
      <audio
        src="https://feeds.soundcloud.com/stream/nameless-episode.mp3"
        controls
        data-enclosure=""
      ></audio>
      <p>Episode notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should inject video enclosure as native video element', async () => {
    const value = '<p>Episode notes</p>'
    const context = withEnclosures([{ url: 'https://example.com/clip.mp4', type: 'video/mp4' }])
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        data-enclosure=""
      ></video>
      <p>Episode notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should inject enclosure before existing content', async () => {
    const value = '<p>Episode notes</p>'
    const result = await transform(
      value,
      withEnclosures([{ url: 'https://example.com/episode.mp3', type: 'audio/mpeg' }]),
    )
    const embedIndex = result.indexOf('<audio')
    const contentIndex = result.indexOf('Episode notes')

    expect(embedIndex).toBeLessThan(contentIndex)
  })

  it('should inject audio enclosure as native audio element', async () => {
    const value = '<p>Episode notes</p>'
    const context = withEnclosures([{ url: 'https://example.com/episode.mp3', type: 'audio/mpeg' }])
    const expected = html`
      <audio
        src="https://example.com/episode.mp3"
        controls
        data-enclosure=""
      ></audio>
      <p>Episode notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should keep a leading double slash in an audio enclosure url', async () => {
    const value = '<p>Episode notes</p>'
    const context = withEnclosures([
      { url: 'https://example.com//episode.mp3', type: 'audio/mpeg' },
    ])
    const expected = html`
      <audio
        src="https://example.com//episode.mp3"
        controls
        data-enclosure=""
      ></audio>
      <p>Episode notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should resolve video enclosure through embedResolver', async () => {
    const value = '<p>Episode notes</p>'
    const result = await transform(
      value,
      withEnclosures([{ url: 'https://www.youtube.com/embed/dQw4w9WgXcQ', medium: 'video' }]),
    )

    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
        data-enclosure=""
      ></div>
      <p>Episode notes</p>
    `

    expect(result).toEqualHtml(expected)
  })

  // The archive serves every kind of item on one url, so only the feed's type picks the player.
  it('should hand the enclosure type to the resolver', async () => {
    const value = '<p>Episode notes</p>'
    const context: TransformContext = {
      ...baseContext,
      widgetResolvers: [archiveIframeEmbedResolver],
      enclosures: [
        {
          url: 'https://archive.org/details/bt2024-06-05.BelmontonBroadway2024SaratogaNY/bt2024-06-05t20.flac',
          type: 'audio/flac',
        },
      ],
    }
    const expected = html`
      <div
        data-enclosure=""
        data-embed-provider="archive"
        data-embed-id="bt2024-06-05.BelmontonBroadway2024SaratogaNY"
        data-embed-src="https://archive.org/embed/bt2024-06-05.BelmontonBroadway2024SaratogaNY/bt2024-06-05t20.flac"
        data-embed-url="https://archive.org/details/bt2024-06-05.BelmontonBroadway2024SaratogaNY/bt2024-06-05t20.flac"
        data-embed-thumbnail="https://archive.org/services/img/bt2024-06-05.BelmontonBroadway2024SaratogaNY"
        data-embed-height="30"
      ></div>
      <p>Episode notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should embed a player URL even when no resolver claims it', async () => {
    const result = await transform(
      '<p>Notes</p>',
      withEnclosures([
        {
          url: 'https://vimeo.com/76979871',
          playerUrl: 'https://player.vimeo.com/video/76979871',
          medium: 'video',
          thumbnails: [{ url: 'https://i.vimeocdn.com/video/76979871.jpg' }],
        },
      ]),
    )

    const expected = html`
      <div
        data-embed-src="https://player.vimeo.com/video/76979871"
        data-embed-thumbnail="https://i.vimeocdn.com/video/76979871.jpg"
        data-enclosure=""
      ></div>
      <p>Notes</p>
    `

    expect(result).toEqualHtml(expected)
  })

  it('should prefer the player URL over the content URL for resolution', async () => {
    const result = await transform(
      '<p>Notes</p>',
      withEnclosures([
        {
          url: 'https://example.com/watch/123',
          playerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
          medium: 'video',
        },
      ]),
    )

    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
        data-enclosure=""
      ></div>
      <p>Notes</p>
    `

    expect(result).toEqualHtml(expected)
  })

  it('should carry the feed thumbnail onto a resolved embed instead of the composed guess', async () => {
    const result = await transform(
      '<p>Notes</p>',
      withEnclosures([
        {
          url: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
          medium: 'video',
          thumbnails: [{ url: 'https://cdn.example.com/feed-thumb.jpg' }],
        },
      ]),
    )

    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://cdn.example.com/feed-thumb.jpg"
        data-embed-ratio="16/9"
        data-enclosure=""
      ></div>
      <p>Notes</p>
    `

    expect(result).toEqualHtml(expected)
  })

  it('should keep the composed thumbnail when the feed provides none', async () => {
    const value = '<p>Notes</p>'
    const context = withEnclosures([
      { url: 'https://www.youtube.com/embed/dQw4w9WgXcQ', medium: 'video' },
    ])
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
        data-enclosure=""
      ></div>
      <p>Notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should carry the enclosure duration onto the embed', async () => {
    const result = await transform(
      '<p>Notes</p>',
      withEnclosures([
        { url: 'https://www.youtube.com/embed/dQw4w9WgXcQ', medium: 'video', duration: 212 },
      ]),
    )

    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
        data-embed-duration="212"
        data-enclosure=""
      ></div>
      <p>Notes</p>
    `

    expect(result).toEqualHtml(expected)
  })

  // A placeholder built from an enclosure carries its urls on the same terms as one built from
  // the markup: every url resolved, the canonical one cleaned, and a listed provider's src cleaned.
  describe('placeholder fields', () => {
    const exampleResolver: WidgetResolver = {
      step: 'block',
      kind: 'embed',
      selector: 'iframe[src*="example.com"]',
      extract: () => ({
        provider: 'example',
        src: 'https://example.com/e/x',
        url: 'https://example.com/watch/x?utm_source=feed',
      }),
    }

    const withExampleResolver = (enclosures: Array<Enclosure>): TransformContext => {
      return {
        ...baseContext,
        widgetResolvers: [exampleResolver],
        baseUrl: 'https://publisher.example/post',
        enclosures,
      }
    }

    it('should resolve a feed thumbnail stated as a relative url', async () => {
      const value = '<p>Content</p>'
      const context = withExampleResolver([
        {
          url: 'https://example.com/e/x',
          medium: 'video',
          thumbnails: [{ url: '/uploads/thumb.jpg' }],
        },
      ])
      const expected = html`
        <div
          data-embed-provider="example"
          data-embed-src="https://example.com/e/x"
          data-embed-url="https://example.com/watch/x?utm_source=feed"
          data-embed-thumbnail="https://publisher.example/uploads/thumb.jpg"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should clean a resolver url with the provided cleanUrlFn', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withExampleResolver([{ url: 'https://example.com/e/x', medium: 'video' }]),
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const expected = html`
        <div
          data-embed-provider="example"
          data-embed-src="https://example.com/e/x"
          data-embed-url="https://example.com/watch/x"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should clean the src with the provided cleanUrlFn', async () => {
      const value = '<p>Content</p>'
      const trackedResolver: WidgetResolver = {
        ...exampleResolver,
        extract: () => ({ provider: 'example', src: 'https://example.com/e/x?utm_source=feed' }),
      }
      const context: TransformContext = {
        ...withExampleResolver([{ url: 'https://example.com/e/x', medium: 'video' }]),
        widgetResolvers: [trackedResolver],
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const expected = html`
        <div
          data-embed-provider="example"
          data-embed-src="https://example.com/e/x"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })
  })

  describe('media sources', () => {
    const unwrapPodtrac = (url: string): string => {
      return url.replace('https://dts.podtrac.com/redirect.mp3/', 'https://')
    }

    it('should clean an audio src with the provided cleanUrlFn', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://dts.podtrac.com/redirect.mp3/example.com/podlove/file/1/episode.mp3',
            type: 'audio/mpeg',
          },
        ]),
        cleanUrlFn: unwrapPodtrac,
      }
      const expected = html`
        <audio
          src="https://example.com/podlove/file/1/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should clean a video src with the provided cleanUrlFn', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://dts.podtrac.com/redirect.mp3/example.com/podlove/file/1/episode.mp4',
            type: 'video/mp4',
          },
        ]),
        cleanUrlFn: unwrapPodtrac,
      }
      const expected = html`
        <video
          src="https://example.com/podlove/file/1/episode.mp4"
          controls
          data-enclosure=""
        ></video>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should clean a video poster with the provided cleanUrlFn', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/episode.mp4',
            type: 'video/mp4',
            thumbnails: [{ url: 'https://example.com/still.jpg?utm_source=feed' }],
          },
        ]),
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const expected = html`
        <video
          src="https://example.com/episode.mp4"
          controls
          poster="https://example.com/still.jpg"
          data-enclosure=""
        ></video>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing when the cleanUrlFn answers with nothing', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://dts.podtrac.com/redirect.mp3/example.com/podlove/file/1/episode.mp3',
            type: 'audio/mpeg',
          },
        ]),
        cleanUrlFn: () => '',
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })
  })

  describe('refused and blank urls', () => {
    const nonPlayerTypes = ['image/jpeg', 'application/pdf']

    it.each(nonPlayerTypes)(
      'should not inject %s when the cleaner answers with nothing',
      async (type) => {
        const value = '<p>Episode notes</p>'
        const context: TransformContext = {
          ...withEnclosures([{ url: 'https://example.com/attachment', type }]),
          cleanUrlFn: () => '',
          matchUrlFn: (url) => url,
        }

        expect(await transform(value, context)).toEqualHtml(value)
      },
    )

    it('should inject every file when the matcher answers with nothing', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/one.mp3', type: 'audio/mpeg' },
          { url: 'https://example.com/two.mp3', type: 'audio/mpeg' },
        ]),
        matchUrlFn: () => '',
      }
      const expected = html`
        <audio src="https://example.com/one.mp3" controls data-enclosure=""></audio>
        <audio src="https://example.com/two.mp3" controls data-enclosure=""></audio>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the file when the player url holds only a control character', async () => {
      const value = '<p>Episode notes</p>'
      const context = withEnclosures([
        { url: 'https://example.com/one.mp3', type: 'audio/mpeg', playerUrl: '\u0001' },
      ])
      const expected = html`
        <audio src="https://example.com/one.mp3" controls data-enclosure=""></audio>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the file when cleanUrlFn refuses the player url', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/one.mp3',
            type: 'audio/mpeg',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <audio src="https://example.com/one.mp3" controls data-enclosure=""></audio>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the file when resolveUrlFn refuses the player url', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/one.mp3',
            type: 'audio/mpeg',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        resolveUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <audio src="https://example.com/one.mp3" controls data-enclosure=""></audio>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the file when cleanUrlFn refuses the player page listed beside it', async () => {
      const value = '<p>Episode notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/one.mp3', type: 'audio/mpeg' },
          { url: 'https://player.example.org/?media_url=https%3A%2F%2Fexample.com%2Fone.mp3' },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <audio src="https://example.com/one.mp3" controls data-enclosure=""></audio>
        <p>Episode notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing for a page url whose player cleanUrlFn refuses', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/watch/one',
            medium: 'video',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = '<p>Notes</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing for a page url whose player resolveUrlFn refuses', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/watch/one',
            medium: 'video',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        resolveUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject nothing for a page url whose player is an rtmp stream', async () => {
      const value = '<p>Notes</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/watch/one',
          medium: 'video',
          playerUrl: 'rtmp://stream.example.org/one',
        },
      ])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject the image of an enclosure whose player url holds only a control character', async () => {
      const value = '<p>Notes</p>'
      const context = withEnclosures([
        { url: 'https://example.com/photo.jpg', type: 'image/jpeg', playerUrl: '\u0001' },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    const unusablePlayerUrls = ['rtmp://stream.example.org/one', 'https://refused.example.org/one']

    it.each(unusablePlayerUrls)(
      'should inject the image beside the player %s',
      async (playerUrl) => {
        const value = '<p>Notes</p>'
        const context: TransformContext = {
          ...withEnclosures([
            { url: 'https://example.com/photo.jpg', type: 'image/jpeg', playerUrl },
          ]),
          cleanUrlFn: (url) => (refusedUrlRegex.test(url) ? undefined : url),
        }
        const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Notes</p>
      `

        expect(await transform(value, context)).toEqualHtml(expected)
      },
    )

    it.each(unusablePlayerUrls)(
      'should link the document beside the player %s',
      async (playerUrl) => {
        const value = '<p>Notes</p>'
        const context: TransformContext = {
          ...withEnclosures([
            { url: 'https://example.com/slides.pdf', type: 'application/pdf', playerUrl },
          ]),
          cleanUrlFn: (url) => (refusedUrlRegex.test(url) ? undefined : url),
        }
        const expected = html`
        <p>Notes</p>
        <div
          data-enclosure=""
          data-file-url="https://example.com/slides.pdf"
          data-file-name="slides.pdf"
          data-file-type="application/pdf"
        ></div>
      `

        expect(await transform(value, context)).toEqualHtml(expected)
      },
    )

    it('should link the document listed beside its refused player page', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/slides.pdf', type: 'application/pdf' },
          { url: 'https://refused.example.org/?file=https%3A%2F%2Fexample.com%2Fslides.pdf' },
        ]),
        cleanUrlFn: (url) => (refusedUrlRegex.test(url) ? undefined : url),
      }
      const expected = html`
        <p>Notes</p>
        <div
          data-enclosure=""
          data-file-url="https://example.com/slides.pdf"
          data-file-name="slides.pdf"
          data-file-type="application/pdf"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject no frame in place of a url the resolver refuses when the player is refused', async () => {
      const value = '<p>Notes</p>'
      const context = withEnclosures([
        {
          url: 'mailto:show@example.com',
          type: 'audio/mpeg',
          playerEmbed: '<iframe src="https://example.net/player/one"></iframe>',
          playerUrl: 'rtmp://stream.example.org/one',
        },
      ])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject a file known by its extension when its player is refused', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/one.mp4',
            medium: 'video',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <video src="https://example.com/one.mp4" controls data-enclosure=""></video>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the file of a group whose page member has a refused player', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/watch/one',
            medium: 'video',
            height: 1080,
            playerUrl: 'https://player.example.org/one',
            groupIndex: 0,
          },
          { url: 'https://example.com/one.mp4', type: 'video/mp4', height: 480, groupIndex: 0 },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <video
          src="https://example.com/one.mp4"
          controls
          height="480"
          data-enclosure=""
        ></video>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject a typed file without an extension when its player is refused', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/episodes/one',
            type: 'audio/mpeg',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <audio src="https://example.com/episodes/one" controls data-enclosure=""></audio>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not give the file the size of a player page cleanUrlFn refuses', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/one.mp4', type: 'video/mp4' },
          {
            url: 'https://player.example.org/?media_url=https%3A%2F%2Fexample.com%2Fone.mp4',
            height: 138,
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <video src="https://example.com/one.mp4" controls data-enclosure=""></video>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing for a page naming a file in its query when its player is refused', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/watch?file=one.mp4',
            medium: 'video',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = '<p>Notes</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing for a wiki file page when its player is refused', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://commons.wikimedia.org/wiki/File:Example.webm',
            medium: 'video',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = '<p>Notes</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing for the frame of an enclosure without a url when its player is refused', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            type: 'audio/mpeg',
            playerEmbed: '<iframe src="https://example.net/embed/one"></iframe>',
            playerUrl: 'https://player.example.org/one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = '<p>Notes</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing for a page listed beside its refused player page', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/watch/one', medium: 'video' },
          { url: 'https://player.example.org/?url=https%3A%2F%2Fexample.com%2Fwatch%2Fone' },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = '<p>Notes</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep the size and title of a refused player page beside an accepted player', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/one.mp4',
            type: 'video/mp4',
            playerUrl: 'https://example.net/embed/one',
          },
          {
            url: 'https://player.example.org/?media_url=https%3A%2F%2Fexample.com%2Fone.mp4',
            height: 138,
            title: 'Episode one',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('player.example.org') ? undefined : url),
      }
      const expected = html`
        <div
          data-enclosure=""
          data-embed-src="https://example.net/embed/one"
          data-embed-height="138"
          data-embed-title="Episode one"
        ></div>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing when resolveUrlFn refuses the player built from a page url', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }]),
        resolveUrlFn: (url) => (url.includes('/embed/') ? undefined : url),
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject nothing when cleanUrlFn refuses the player built from a page url', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }]),
        cleanUrlFn: (url) => (url.includes('/embed/') ? undefined : url),
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject nothing when cleanUrlFn refuses the player of a page the feed calls a video', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', medium: 'video' },
        ]),
        cleanUrlFn: (url) => (url.includes('/embed/') ? undefined : url),
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject the file when cleanUrlFn refuses its player and rewrites its url to one with no extension', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://feeds.soundcloud.com/stream/2386923495-linear-digressions-ai.mp3',
            type: 'audio/mpeg',
          },
        ]),
        widgetResolvers: [soundcloudEmbedResolver],
        cleanUrlFn: (url) => {
          if (url.includes('w.soundcloud.com')) {
            return
          }

          return url.startsWith('https://proxy.example.com/') ? url : 'https://proxy.example.com/1'
        },
      }
      const expected = html`
        <audio src="https://proxy.example.com/1" controls data-enclosure=""></audio>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the file when cleanUrlFn refuses the player built from its player url', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/one.mp4',
            type: 'video/mp4',
            playerUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('/embed/') ? undefined : url),
      }
      const expected = html`
        <video src="https://example.com/one.mp4" controls data-enclosure=""></video>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing when cleanUrlFn refuses the player url of a page the feed calls a video', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            type: 'video/mp4',
            playerUrl: 'https://www.youtube.com/v/dQw4w9WgXcQ',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('/embed/') ? undefined : url),
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject nothing when cleanUrlFn refuses the player of a wiki file page', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://commons.wikimedia.org/wiki/File:Example.webm', type: 'video/webm' },
        ]),
        widgetResolvers: [wikimediaEmbedResolver],
        cleanUrlFn: (url) => (url.includes('embedplayer') ? undefined : url),
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject the typed file with no extension when cleanUrlFn refuses its player', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/episodes/one',
            type: 'audio/mpeg',
            playerUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          },
        ]),
        cleanUrlFn: (url) => (url.includes('/embed/') ? undefined : url),
      }
      const expected = html`
        <audio src="https://example.com/episodes/one" controls data-enclosure=""></audio>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the file of a group when cleanUrlFn refuses the player of its page', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            medium: 'video',
            height: 1080,
            groupIndex: 0,
          },
          { url: 'https://example.com/one.mp4', type: 'video/mp4', height: 480, groupIndex: 0 },
        ]),
        cleanUrlFn: (url) => (url.includes('/embed/') ? undefined : url),
      }
      const expected = html`
        <video
          src="https://example.com/one.mp4"
          controls
          height="480"
          data-enclosure=""
        ></video>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject the player of a group page over a smaller file when no hook refuses it', async () => {
      const value = '<p>Notes</p>'
      const context = withEnclosures([
        {
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          medium: 'video',
          height: 1080,
          groupIndex: 0,
        },
        { url: 'https://example.com/one.mp4', type: 'video/mp4', height: 480, groupIndex: 0 },
      ])
      const expected = html`
        <div
          data-enclosure=""
          data-embed-provider="youtube"
          data-embed-id="dQw4w9WgXcQ"
          data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
          data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
          data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
          data-embed-ratio="16/9"
        ></div>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    describe('a player built from the player url and refused by cleanUrlFn', () => {
      const playerUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
      const withRefusedPlayer = (enclosures: Array<Enclosure>): TransformContext => {
        return {
          ...withEnclosures(enclosures),
          cleanUrlFn: (url) => (refusedUrlRegex.test(url) ? undefined : url),
        }
      }

      it('should link a url of no stated kind', async () => {
        const value = '<p>Notes</p>'
        const context = withRefusedPlayer([{ url: 'https://example.com/item/one', playerUrl }])
        const expected = html`
          <p>Notes</p>
          <div
            data-enclosure=""
            data-file-url="https://example.com/item/one"
            data-file-name="one"
          ></div>
        `

        expect(await transform(value, context)).toEqualHtml(expected)
      })

      it('should link a document', async () => {
        const value = '<p>Notes</p>'
        const context = withRefusedPlayer([
          { url: 'https://example.com/slides.pdf', type: 'application/pdf', playerUrl },
        ])
        const expected = html`
          <p>Notes</p>
          <div
            data-enclosure=""
            data-file-url="https://example.com/slides.pdf"
            data-file-name="slides.pdf"
            data-file-type="application/pdf"
          ></div>
        `

        expect(await transform(value, context)).toEqualHtml(expected)
      })

      it('should inject an image', async () => {
        const value = '<p>Notes</p>'
        const context = withRefusedPlayer([
          { url: 'https://example.com/photo.jpg', type: 'image/jpeg', playerUrl },
        ])
        const expected = html`
          <img src="https://example.com/photo.jpg" data-enclosure="">
          <p>Notes</p>
        `

        expect(await transform(value, context)).toEqualHtml(expected)
      })

      it('should not inject the feed logo', async () => {
        const value = '<p>Notes</p>'
        const context: TransformContext = {
          ...withRefusedPlayer([
            { url: 'https://example.com/logo.png', type: 'image/png', playerUrl },
          ]),
          feedImageUrls: ['https://example.com/logo.png'],
        }

        expect(await transform(value, context)).toEqualHtml(value)
      })

      const videoPages = ['https://example.com/watch/one', 'https://example.com/watch?file=one.mp4']

      it.each(videoPages)('should inject nothing for the page %s of a video', async (url) => {
        const value = '<p>Notes</p>'
        const context = withRefusedPlayer([{ url, medium: 'video', playerUrl }])

        expect(await transform(value, context)).toEqualHtml(value)
      })

      const unshownUrls = ['https://example.com/watch/one', 'https://refused.example.org/one.mp4']

      it.each(unshownUrls)('should inject the file of a group over %s', async (url) => {
        const value = '<p>Notes</p>'
        const context = withRefusedPlayer([
          { url, medium: 'video', height: 1080, playerUrl, groupIndex: 0 },
          { url: 'https://example.com/two.mp4', type: 'video/mp4', height: 480, groupIndex: 0 },
        ])
        const expected = html`
          <video
            src="https://example.com/two.mp4"
            controls
            height="480"
            data-enclosure=""
          ></video>
          <p>Notes</p>
        `

        expect(await transform(value, context)).toEqualHtml(expected)
      })
    })

    it('should keep the thumbnail of the resolver when cleanUrlFn refuses the one the feed states', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            thumbnails: [{ url: 'https://example.com/thumbnail.jpg' }],
          },
        ]),
        cleanUrlFn: (url) => (url.startsWith('https://example.com/') ? undefined : url),
      }
      const expected = html`
        <div
          data-enclosure=""
          data-embed-provider="youtube"
          data-embed-id="dQw4w9WgXcQ"
          data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
          data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
          data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
          data-embed-ratio="16/9"
        ></div>
        <p>Notes</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not inject the feed logo a relative url names', async () => {
      const value = '<p>Notes</p>'
      const context: TransformContext = {
        ...withEnclosures([{ url: 'https://example.com/logo.png', type: 'image/png' }]),
        baseUrl: 'https://example.com/post',
        feedImageUrls: ['/logo.png'],
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })
  })

  describe('image enclosures', () => {
    it('should inject image enclosure as img element', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([{ url: 'https://example.com/photo.jpg', type: 'image/jpeg' }])
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should clean the src with the provided cleanUrlFn', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/photo.jpg?utm_source=feed', type: 'image/jpeg' },
        ]),
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should detect image by medium field', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([{ url: 'https://example.com/photo.jpg', medium: 'image' }])
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject multiple image enclosures as stacked images in order', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/one.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/two.jpg', type: 'image/jpeg' },
      ])
      const expected = html`
        <img src="https://example.com/one.jpg" data-enclosure="">
        <img src="https://example.com/two.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject both image and audio enclosures', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
        { url: 'https://example.com/cover.jpg', type: 'image/jpeg' },
      ])
      const expected = html`
        <audio
          src="https://example.com/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <img src="https://example.com/cover.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should emit width, height, and alt on image enclosure when provided', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          width: 800,
          height: 600,
          title: 'A photo',
        },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" width="800" height="600" alt="A photo" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should hang the description of an image enclosure in a figcaption', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          title: 'A comedian poses on the red carpet.',
          description: 'The comedian, seen here in March 2026, denies the claims. Getty Images',
        },
      ])
      const expected = html`
        <figure>
          <img src="https://example.com/photo.jpg" alt="A comedian poses on the red carpet." data-enclosure="">
          <figcaption>The comedian, seen here in March 2026, denies the claims. Getty Images</figcaption>
        </figure>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should caption each image enclosure with its own description', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/first.jpg',
          type: 'image/jpeg',
          description: 'The harbour at dawn.',
        },
        { url: 'https://example.com/second.jpg', type: 'image/jpeg' },
      ])
      const expected = html`
        <figure>
          <img src="https://example.com/first.jpg" data-enclosure="">
          <figcaption>The harbour at dawn.</figcaption>
        </figure>
        <img src="https://example.com/second.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not caption an image enclosure whose description repeats its title', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          title: 'The harbour at dawn.',
          description: ' the Harbour  at dawn. ',
        },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" alt="The harbour at dawn." data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not caption an image enclosure whose description repeats the item title', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/photo.jpg',
            type: 'image/jpeg',
            description: 'Harbour reopens after the storm',
          },
        ]),
        articleTitle: 'Harbour reopens after the storm',
      }
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not caption an image enclosure whose description the content already carries', async () => {
      const value = '<p>The harbour reopened on Monday. Boats returned by noon.</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          description: 'The harbour reopened on Monday.',
        },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>The harbour reopened on Monday. Boats returned by noon.</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it.each(nonCaptionDescriptions)(
      'should not caption an image enclosure described as %s',
      async (description) => {
        const value = '<p>Content</p>'
        const context = withEnclosures([
          { url: 'https://example.com/photo.jpg', type: 'image/jpeg', description },
        ])
        const expected = html`
          <img src="https://example.com/photo.jpg" data-enclosure="">
          <p>Content</p>
        `

        expect(await transform(value, context)).toEqualHtml(expected)
      },
    )

    it.each(shortCaptions)('should keep a short caption such as %s', async (description) => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/photo.jpg', type: 'image/jpeg', description },
      ])
      const expected = html`
        <figure>
          <img src="https://example.com/photo.jpg" data-enclosure="">
          <figcaption>${description}</figcaption>
        </figure>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should decode the entities a feed leaves in a caption', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          description: 'The harbour&#039;s new pier &amp; its lamps.',
        },
      ])
      const expected = html`
        <figure>
          <img src="https://example.com/photo.jpg" data-enclosure="">
          <figcaption>The harbour's new pier &amp; its lamps.</figcaption>
        </figure>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should decode the entities a feed leaves in a title', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          title: 'Salt &#039;n&#039; Pepper',
        },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" alt="Salt 'n' Pepper" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep an ampersand that starts no entity in a caption', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          description:
            'Fish & chips from https://example.com/?a=1&copy=2&copyright;in 4 < 5 minutes.',
        },
      ])
      const expected = html`
        <figure>
          <img src="https://example.com/photo.jpg" data-enclosure="">
          <figcaption>Fish &amp; chips from https://example.com/?a=1&amp;copy=2&amp;copyright;in 4 &lt; 5 minutes.</figcaption>
        </figure>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not caption an image enclosure whose escaped description repeats the escaped item title', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/photo.jpg',
            type: 'image/jpeg',
            description: 'The harbour&apos;s pier reopens',
          },
        ]),
        articleTitle: 'The harbour&apos;s pier reopens',
      }
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not caption an image enclosure whose escaped description the content already carries', async () => {
      const value = "<p>The harbour's pier reopened on Monday.</p>"
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          description: 'The harbour&#039;s pier reopened on Monday.',
        },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>The harbour's pier reopened on Monday.</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not caption an image enclosure whose description the escaped content already carries', async () => {
      const value = '<p>The harbour&amp;#039;s pier reopened on Monday.</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          description: 'The harbour&#039;s pier reopened on Monday.',
        },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>The harbour&amp;#039;s pier reopened on Monday.</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should caption an image enclosure whose title is a number', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          // @ts-expect-error: This is for testing purposes.
          title: 2024,
          description: 'The harbour at dawn.',
        },
      ])
      const expected = html`
        <figure>
          <img src="https://example.com/photo.jpg" alt="2024" data-enclosure="">
          <figcaption>The harbour at dawn.</figcaption>
        </figure>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should be idempotent over a captioned image enclosure', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/photo.jpg',
          type: 'image/jpeg',
          description: 'The harbour at dawn.',
        },
      ])
      const once = await transform(value, context)
      const twice = await transform(once, context)

      expect(twice).toEqualHtml(once)
    })

    it('should resolve a relative image enclosure url against the base url', async () => {
      const value = '<p>Content</p>'
      const context = {
        ...withEnclosures([{ url: '/photo.jpg', type: 'image/jpeg' }]),
        baseUrl: 'https://example.com',
      }
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not inject an image enclosure when content already has an image', async () => {
      const value = html`
        <p>Content</p>
        <img src="https://example.com/inline.jpg">
      `
      const context = withEnclosures([{ url: 'https://example.com/photo.jpg', type: 'image/jpeg' }])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should not inject an image enclosure when content has a picture element', async () => {
      const value = html`
        <picture>
          <img src="https://example.com/inline.jpg">
        </picture>
      `
      const context = withEnclosures([{ url: 'https://example.com/photo.jpg', type: 'image/jpeg' }])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should not inject the image enclosure that is the thumbnail of a player', async () => {
      const value = html`
        <div
          data-embed-id="dQw4w9WgXcQ"
          data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
          data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        ></div>
      `
      const context = withEnclosures([
        { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', type: 'image/jpeg' },
      ])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject an image enclosure beside a player whose thumbnail is another picture', async () => {
      const value = html`
        <div
          data-embed-id="dQw4w9WgXcQ"
          data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
          data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        ></div>
      `
      const context = withEnclosures([
        { url: 'https://example.com/uploads/featured.jpg', type: 'image/jpeg' },
      ])
      const expected = html`
        <img src="https://example.com/uploads/featured.jpg" data-enclosure="">
        <div
          data-embed-id="dQw4w9WgXcQ"
          data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
          data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should still inject audio and video enclosures when content has an image', async () => {
      const value = '<p>Content</p><img src="https://example.com/inline.jpg">'
      const context = withEnclosures([
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
        { url: 'https://example.com/clip.mp4', type: 'video/mp4' },
        { url: 'https://example.com/cover.jpg', type: 'image/jpeg' },
      ])
      const expected = html`
        <audio
          src="https://example.com/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <video
          src="https://example.com/clip.mp4"
          controls
          data-enclosure=""
        ></video>
        <p>Content</p>
        <img src="https://example.com/inline.jpg">
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not inject a gravatar avatar as the lead image of imageless content', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://2.gravatar.com/avatar/abc123?s=96&d=identicon', type: 'image/jpeg' },
      ])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should keep a real image enclosure and skip the gravatar avatar in the same item', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://gravatar.com/avatar/abc123', type: 'image/jpeg' },
        { url: 'https://example.com/photo.jpg', type: 'image/jpeg' },
      ])
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject one image when enclosures differ only by query, keeping the original', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/cover.jpg?w=300', type: 'image/jpeg' },
        { url: 'https://example.com/cover.jpg', type: 'image/jpeg' },
      ])
      const expected = html`
        <img src="https://example.com/cover.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not inject a gravatar avatar that states no scheme', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: '//2.gravatar.com/avatar/abc123?s=96&d=identicon', type: 'image/jpeg' },
      ])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    // Substack puts a post's cover image in the enclosure, and a post with no cover gets the
    // publication logo there instead, so the logo would head every imageless post.
    it('should not inject an image enclosure that is the feed image', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([{ url: 'https://example.com/logo.png', type: 'image/jpeg' }]),
        feedImageUrls: ['https://example.com/logo.png'],
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should not inject an image enclosure that matchUrlFn maps to the feed image', async () => {
      const value = '<p>Content</p>'
      const matchUrlFn = (url: string) => {
        return url ===
          'https://substackcdn.com/image/fetch/w_256/https%3A%2F%2Fexample.com%2Flogo.png'
          ? 'https://example.com/logo.png'
          : url
      }
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://substackcdn.com/image/fetch/w_256/https%3A%2F%2Fexample.com%2Flogo.png',
            type: 'image/jpeg',
          },
        ]),
        feedImageUrls: ['https://example.com/logo.png'],
        matchUrlFn,
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })
    it('should inject an image enclosure sharing only an extensionless endpoint with the feed image', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'http://media.releasewire.com/photos/show/?id=130537', type: 'image/jpeg' },
        ]),
        feedImageUrls: ['http://media.releasewire.com/photos/show/?id=68004&size=small'],
      }
      const expected = html`
        <img
          src="http://media.releasewire.com/photos/show/?id=130537"
          data-enclosure=""
        >
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep a real image enclosure and skip the feed image in the same item', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/logo.png', type: 'image/jpeg' },
          { url: 'https://example.com/photo.jpg', type: 'image/jpeg' },
        ]),
        feedImageUrls: ['https://example.com/logo.png'],
      }
      const expected = html`
        <img src="https://example.com/photo.jpg" data-enclosure="">
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })
  })

  describe('player page enclosures', () => {
    it('should merge a player page enclosure with its media file into one embed', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3' },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ])
      const expected = html`
        <div
          data-embed-src="https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    // Width and height are one measurement and come from one side. A feed stating only a width
    // beside a resolver's fixed player height once produced 320x138 for a fluid-width bar, a box
    // nobody measured. The two never merge, and a lone width does not take the slot either: the
    // reader lays a bar out from the player height and nothing at all from a width on its own.
    it('should keep the resolver height rather than merge it with the width the feed states', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://player.blubrry.com/id/12345678/', type: 'text/html', width: 320 },
        ]),
        widgetResolvers: [blubrryIframeEmbedResolver],
      }
      const expected = html`
        <div
          data-embed-provider="blubrry"
          data-embed-id="12345678"
          data-embed-src="https://player.blubrry.com/id/12345678/"
          data-embed-height="164"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    // Acast's player is 190 tall whatever the carrier says, which is why the resolver opts out of
    // declared sizes. A feed's stated size is the same kind of claim as a publisher's markup, so
    // the opt-out covers it too.
    it('should keep the resolver height over the feed size when the resolver ignores declared sizes', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://embed.acast.com/myshow/myepisode', type: 'text/html', width: 320 },
        ]),
        widgetResolvers: [acastEmbedResolver],
      }
      const expected = html`
        <div
          data-embed-provider="acast"
          data-embed-id="myshow/myepisode"
          data-embed-src="https://embed.acast.com/myshow/myepisode"
          data-embed-height="190"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep the resolver height when the feed states no size at all', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([{ url: 'https://embed.acast.com/myshow/myepisode', type: 'text/html' }]),
        widgetResolvers: [acastEmbedResolver],
      }
      const expected = html`
        <div
          data-embed-provider="acast"
          data-embed-id="myshow/myepisode"
          data-embed-src="https://embed.acast.com/myshow/myepisode"
          data-embed-height="190"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should parse a playerEmbed enclosure and merge it with its media file', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          playerEmbed:
            '<iframe src="https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3&amp;modern=1" scrolling="no" width="100%" height="165"></iframe>',
        },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ])
      const expected = html`
        <div
          data-embed-src="https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3&amp;modern=1"
          data-embed-height="165"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })
  })

  it('should inject an enclosure without type or medium as a file', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([{ url: 'https://example.com/file.bin' }])
    const expected = html`
      <p>Content</p>
      <div
        data-file-url="https://example.com/file.bin"
        data-file-name="file.bin"
        data-enclosure=""
      ></div>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should inject multiple enclosures', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
      { url: 'https://example.com/clip.mp4', type: 'video/mp4' },
    ])
    const expected = html`
      <audio
        src="https://example.com/episode.mp3"
        controls
        data-enclosure=""
      ></audio>
      <video
        src="https://example.com/clip.mp4"
        controls
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should detect audio by medium field', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([{ url: 'https://example.com/episode.mp3', medium: 'audio' }])
    const expected = html`
      <audio
        src="https://example.com/episode.mp3"
        controls
        data-enclosure=""
      ></audio>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should detect video by medium field', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([{ url: 'https://example.com/clip.mp4', medium: 'video' }])
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should do nothing when no enclosures', async () => {
    const value = '<p>Content</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should do nothing when enclosures is empty', async () => {
    const value = '<p>Content</p>'

    expect(await transform(value, withEnclosures([]))).toEqualHtml(value)
  })

  it('should resolve enclosure with unrecognized type through resolver', async () => {
    const value = '<p>Content</p>'
    const result = await transform(
      value,
      withEnclosures([
        { url: 'https://www.youtube.com/v/dQw4w9WgXcQ', type: 'application/x-shockwave-flash' },
      ]),
    )

    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
        data-enclosure=""
      ></div>
      <p>Content</p>
    `

    expect(result).toEqualHtml(expected)
  })

  it('should use resolver type over enclosure medium', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      { url: 'https://www.youtube.com/embed/dQw4w9WgXcQ', medium: 'video' },
    ])
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="dQw4w9WgXcQ"
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        data-embed-ratio="16/9"
        data-enclosure=""
      ></div>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should skip a flash file enclosure', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      { url: 'https://example.com/widget.swf', type: 'application/x-shockwave-flash' },
    ])

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should skip enclosure with javascript: url', async () => {
    const value = '<p>Content</p>'

    const result = await transform(
      value,
      withEnclosures([{ url: 'javascript:alert(1)', medium: 'video' }]),
    )

    expect(result).toEqualHtml(value)
  })

  it('should skip enclosure with data: url', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([{ url: 'data:text/html,<script>1</script>', medium: 'video' }])

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should inject a relative enclosure url when baseUrl resolves it', async () => {
    const value = '<p>Content</p>'
    const context = {
      ...withEnclosures([{ url: '/clip.mp4', type: 'video/mp4' }]),
      baseUrl: 'https://example.com',
    }
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should resolve a relative poster against the base url', async () => {
    const value = '<p>Content</p>'
    const context = {
      ...withEnclosures([
        {
          url: 'https://example.com/clip.mp4',
          type: 'video/mp4',
          thumbnails: [{ url: '/thumb.jpg' }],
        },
      ]),
      baseUrl: 'https://example.com',
    }
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        poster="https://example.com/thumb.jpg"
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should skip a relative enclosure url when baseUrl is missing', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([{ url: '/clip.mp4', type: 'video/mp4' }])

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should emit width and height on video enclosure when provided', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      { url: 'https://example.com/clip.mp4', type: 'video/mp4', width: 1280, height: 720 },
    ])
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        width="1280"
        height="720"
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should emit poster on video enclosure from first thumbnail', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      {
        url: 'https://example.com/clip.mp4',
        type: 'video/mp4',
        thumbnails: [
          { url: 'https://example.com/poster-large.jpg', width: 1280, height: 720 },
          { url: 'https://example.com/poster-small.jpg' },
        ],
      },
    ])
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        poster="https://example.com/poster-large.jpg"
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should not emit poster when thumbnails is an empty array', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      { url: 'https://example.com/clip.mp4', type: 'video/mp4', thumbnails: [] },
    ])
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should leave an unsafe poster for neutralizeUnsafeUrls to handle downstream', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      {
        url: 'https://example.com/clip.mp4',
        type: 'video/mp4',
        thumbnails: [{ url: 'javascript:alert(1)' }],
      },
    ])
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        poster="about:blank"
        data-enclosure=""
      ></video>
      <p>Content</p>
    `
    const result = await applyDomTransforms(parseHtml(value), [
      injectEnclosures(context),
      neutralizeUnsafeUrls(context),
    ])

    expect(result).toEqualHtml(expected)
  })

  it('should not emit width, height, or poster on audio enclosure', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      {
        url: 'https://example.com/episode.mp3',
        type: 'audio/mpeg',
        width: 1280,
        height: 720,
        thumbnails: [{ url: 'https://example.com/cover.jpg' }],
      },
    ])
    const expected = html`
      <audio
        src="https://example.com/episode.mp3"
        controls
        data-enclosure=""
      ></audio>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should not emit width or height on video enclosure when missing', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([{ url: 'https://example.com/clip.mp4', type: 'video/mp4' }])
    const expected = html`
      <video
        src="https://example.com/clip.mp4"
        controls
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  // Untrusted feed data doesn't honor the required-`url` type.
  it('should skip an enclosure without a url instead of throwing', async () => {
    const value = '<p>Episode notes</p>'
    const result = await transform(value, withEnclosures([{ type: 'image/png' }]))

    expect(result).toEqualHtml(value)
  })

  it('should skip a malformed enclosure while still injecting valid ones', async () => {
    const value = '<p>Episode notes</p>'
    const context = withEnclosures([
      { type: 'image/png' },
      { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
    ])
    const expected = html`
      <audio
        src="https://example.com/episode.mp3"
        controls
        data-enclosure=""
      ></audio>
      <p>Episode notes</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should inject the video of a media group whose other member has no url', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      { type: 'video/mp4', height: 1080, groupIndex: 0 },
      { url: 'https://example.com/clip.mp4', type: 'video/mp4', groupIndex: 0 },
    ])
    const expected = html`
      <video src="https://example.com/clip.mp4" controls data-enclosure=""></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should inject one video for a media group', async () => {
    const value = '<p>Content</p>'
    const context = withEnclosures([
      {
        url: 'https://example.com/clip-360.mp4',
        type: 'video/mp4',
        width: 640,
        height: 360,
        groupIndex: 0,
      },
      {
        url: 'https://example.com/clip-1080.mp4',
        type: 'video/mp4',
        width: 1920,
        height: 1080,
        groupIndex: 0,
      },
    ])
    const expected = html`
      <video
        src="https://example.com/clip-1080.mp4"
        width="1920"
        height="1080"
        controls
        data-enclosure=""
      ></video>
      <p>Content</p>
    `

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  describe('equal sources', () => {
    it('should inject one placeholder when two enclosures name the same player', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/download/clip.mp4',
          type: 'video/mp4',
          playerUrl: 'https://example.com/videos/embed/clip',
        },
        {
          url: 'https://example.com/streams/clip-2160.mp4',
          type: 'video/mp4',
          height: 2160,
          playerUrl: 'https://example.com/videos/embed/clip',
        },
      ])
      const expected = html`
        <div
          data-embed-src="https://example.com/videos/embed/clip"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject one element when two enclosures name the same file', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg', duration: 1935 },
      ])
      const expected = html`
        <audio
          src="https://example.com/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject one element when two enclosures differ only by a tracking parameter', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          { url: 'https://example.com/episode.mp3?utm_source=feed', type: 'audio/mpeg' },
          { url: 'https://example.com/episode.mp3?utm_source=web', type: 'audio/mpeg' },
        ]),
        cleanUrlFn: (url) => url.split('?')[0],
      }
      const expected = html`
        <audio
          src="https://example.com/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject one element when two enclosures name the same file over http and https', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'http://example.com/episode.mp3', type: 'audio/mpeg' },
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
      ])
      const expected = html`
        <audio
          src="http://example.com/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject one element when two enclosures differ only by a media fragment', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
        { url: 'https://example.com/episode.mp3#t=30', type: 'audio/mpeg' },
      ])
      const expected = html`
        <audio
          src="https://example.com/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep two players that name different documents by their hash', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { playerUrl: 'https://e.issuu.com/embed.html#111111/222222' },
        { playerUrl: 'https://e.issuu.com/embed.html#333333/444444' },
      ])
      const expected = html`
        <div
          data-embed-src="https://e.issuu.com/embed.html#111111/222222"
          data-enclosure=""
        ></div>
        <div
          data-embed-src="https://e.issuu.com/embed.html#333333/444444"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep two players that name different files', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/clip-a.mp4', type: 'video/mp4' },
        { url: 'https://example.com/clip-b.mp4', type: 'video/mp4' },
      ])
      const expected = html`
        <video
          src="https://example.com/clip-a.mp4"
          controls
          data-enclosure=""
        ></video>
        <video
          src="https://example.com/clip-b.mp4"
          controls
          data-enclosure=""
        ></video>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })
  })

  describe('file enclosures', () => {
    it('should clean the url with the provided cleanUrlFn', async () => {
      const value = '<p>Content</p>'
      const context: TransformContext = {
        ...withEnclosures([
          {
            url: 'https://example.com/files/report.pdf?utm_source=feed',
            type: 'application/pdf',
            title: 'Annual report',
          },
        ]),
        cleanUrlFn: (url) => url.split('?')[0] ?? url,
      }
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://example.com/files/report.pdf"
          data-file-name="Annual report"
          data-file-type="application/pdf"
          data-enclosure=""
        ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject a document after the content with its name, type and size', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/files/report.pdf',
          type: 'application/pdf',
          title: 'Annual report',
          length: 204800,
        },
      ])
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://example.com/files/report.pdf"
          data-file-name="Annual report"
          data-file-type="application/pdf"
          data-file-size="204800"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should name a file without a title by its decoded path segment', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/files/minutes%202026.pdf', type: 'application/pdf' },
      ])
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://example.com/files/minutes%202026.pdf"
          data-file-name="minutes 2026.pdf"
          data-file-type="application/pdf"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep a segment that is not valid percent encoding as written', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/files/report%zz.pdf', type: 'application/pdf' },
      ])
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://example.com/files/report%zz.pdf"
          data-file-name="report%zz.pdf"
          data-file-type="application/pdf"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should name a file whose url has no path by its host', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://files.example.com/', type: 'application/zip' },
      ])
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://files.example.com/"
          data-file-name="files.example.com"
          data-file-type="application/zip"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject a torrent as a file', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/clip-1080.torrent', type: 'application/x-bittorrent' },
      ])
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://example.com/clip-1080.torrent"
          data-file-name="clip-1080.torrent"
          data-file-type="application/x-bittorrent"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject an executable as a file', async () => {
      const value = '<p>Release notes</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/releases/app-2.4.dmg',
          type: 'application/x-apple-diskimage',
          medium: 'executable',
          length: 52428800,
        },
      ])
      const expected = html`
        <p>Release notes</p>
        <div
          data-file-url="https://example.com/releases/app-2.4.dmg"
          data-file-name="app-2.4.dmg"
          data-file-type="application/x-apple-diskimage"
          data-file-size="52428800"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject a file of unknown type', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/download?id=42', type: 'application/octet-stream' },
      ])
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://example.com/download?id=42"
          data-file-name="download"
          data-file-type="application/octet-stream"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should put players before the content and files after it, each in feed order', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/slides.pdf', type: 'application/pdf' },
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
        { url: 'https://example.com/sources.zip', type: 'application/zip' },
      ])
      const expected = html`
        <audio
          src="https://example.com/episode.mp3"
          controls
          data-enclosure=""
        ></audio>
        <p>Content</p>
        <div
          data-file-url="https://example.com/slides.pdf"
          data-file-name="slides.pdf"
          data-file-type="application/pdf"
          data-enclosure=""
      ></div>
        <div
          data-file-url="https://example.com/sources.zip"
          data-file-name="sources.zip"
          data-file-type="application/zip"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject a file when the content has an image', async () => {
      const value = '<p>Content</p><img src="https://example.com/inline.jpg">'
      const context = withEnclosures([
        { url: 'https://example.com/slides.pdf', type: 'application/pdf' },
      ])
      const expected = html`
        <p>Content</p>
        <img src="https://example.com/inline.jpg">
        <div
          data-file-url="https://example.com/slides.pdf"
          data-file-name="slides.pdf"
          data-file-type="application/pdf"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should not turn an image left out for the content image into a file', async () => {
      const value = '<p>Content</p><img src="https://example.com/inline.jpg">'
      const context = withEnclosures([{ url: 'https://example.com/cover.jpg', type: 'image/jpeg' }])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should inject a file named twice once', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/slides.pdf', type: 'application/pdf' },
        { url: 'https://example.com/slides.pdf', type: 'application/pdf', length: 1024 },
      ])
      const expected = html`
        <p>Content</p>
        <div
          data-file-url="https://example.com/slides.pdf"
          data-file-name="slides.pdf"
          data-file-type="application/pdf"
          data-enclosure=""
      ></div>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should skip a file with an unsafe url', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([{ url: 'javascript:alert(1)', type: 'application/pdf' }])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should not inject a file again on a repeat run', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        { url: 'https://example.com/slides.pdf', type: 'application/pdf' },
      ])
      const once = await transform(value, context)

      expect(await transform(once, context)).toEqualHtml(once)
    })
  })

  describe('flash enclosures', () => {
    // The guard sits behind the resolver pass, so a console url on a platform feedsweep knows is
    // still rebuilt into a working embed instead of being dropped as Flash.
    it('should still repair a flash player url a resolver claims', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/clip.mp4',
          type: 'video/mp4',
          playerUrl: 'https://www.youtube.com/v/dQw4w9WgXcQ',
        },
      ])
      const expected = html`
        <div
          data-embed-provider="youtube"
          data-embed-id="dQw4w9WgXcQ"
          data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
          data-embed-url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
          data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
          data-embed-ratio="16/9"
          data-enclosure=""
        ></div>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should play the enclosure file when the player url is flash', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/clip.mp4',
          type: 'video/mp4',
          playerUrl: 'https://player.example.com/player.swf',
        },
      ])
      const expected = html`
        <video
          src="https://example.com/clip.mp4"
          controls
          data-enclosure=""
        ></video>
        <p>Content</p>
      `

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should inject nothing for a flash file the feed calls a video', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([{ url: 'https://example.com/player.swf', medium: 'video' }])

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should be idempotent over a flash player url', async () => {
      const value = '<p>Content</p>'
      const context = withEnclosures([
        {
          url: 'https://example.com/clip.mp4',
          type: 'video/mp4',
          playerUrl: 'https://player.example.com/player.swf',
        },
      ])
      const once = await transform(value, context)
      const twice = await transform(once, context)

      expect(twice).toEqualHtml(once)
    })
  })

  it('should be idempotent', async () => {
    const value = '<p>Episode notes</p>'
    const context = withEnclosures([
      { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
      { url: 'https://www.youtube.com/embed/dQw4w9WgXcQ', medium: 'video' },
    ])
    const once = await transform(value, context)
    const twice = await transform(once, context)

    expect(twice).toEqualHtml(once)
  })
})
