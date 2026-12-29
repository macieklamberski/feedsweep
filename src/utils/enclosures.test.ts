import { describe, expect, it } from 'bun:test'
import { fixMalformedQuery } from 'trousse'
import type { Enclosure, TransformContext } from '../types.js'
import {
  buildMediaFingerprint,
  isEnclosureKind,
  prepareEnclosures,
  readEnclosure,
} from './enclosures.js'
import { baseContext, describeForEachParser } from './tests.js'

describeForEachParser('prepareEnclosures', (parseHtml) => {
  const prepare = (
    enclosures: Array<Enclosure>,
    context: TransformContext = baseContext,
  ): Array<Enclosure> => {
    const document = parseHtml('')
    const read = enclosures.map((enclosure) => readEnclosure(enclosure, document, context))

    return prepareEnclosures(read, context)
  }

  const prepareUrls = (
    enclosures: Array<Enclosure>,
    context: TransformContext = baseContext,
  ): Array<string | undefined> => {
    return prepare(enclosures, context).map((enclosure) => enclosure.url)
  }

  describe('image variants', () => {
    it('should keep the original when two urls differ only by query', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/cover.jpg?w=300', type: 'image/jpeg' },
        { url: 'https://example.com/cover.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/cover.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    // A feed listing one picture as both a native enclosure and a media:content can spell the
    // two differently, and the fingerprint that collapses them only compares hosts and paths.
    it('should collapse two urls that differ only by a missing scheme', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/cover.jpg', type: 'image/jpeg' },
        { url: '//example.com/cover.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/cover.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should collapse a WordPress -WxH variant to the full-res original', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/uploads/photo.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/uploads/photo-800x450.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/uploads/photo.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should keep the larger of two sized variants', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/cover.jpg?w=300', type: 'image/jpeg' },
        { url: 'https://example.com/cover.jpg?w=900', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/cover.jpg?w=900']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should keep the higher-ranked size keyword when neither url encodes a size', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/photos/sunset/large.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/photos/sunset/small.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/photos/sunset/large.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    // Order is what the ranking replaces, so the smaller keyword arriving first has to lose too.
    it('should keep the higher-ranked size keyword when the smaller one comes first', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/photos/sunset/small.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/photos/sunset/large.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/photos/sunset/large.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    // "preview" is a thumbnail on one host and the full image on another, so it ranks 0 and
    // cannot decide: the first enclosure stays, as it did before any keyword was read.
    it('should keep the first variant when one size keyword is unrankable', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/photos/sunset/preview.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/photos/sunset/small.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/photos/sunset/preview.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    // The size keyword is read off the path, so a segment naming a member every object inherits
    // reaches that table too. Read as a rank it outranks nothing and decides nothing, which
    // leaves the no-query url to settle the pair, exactly as the unknown segment below does.
    it('should let no size keyword decide when a segment names an inherited member', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/photos/constructor/small.jpg?v=2', type: 'image/jpeg' },
        { url: 'https://example.com/photos/constructor', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/photos/constructor']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should let no size keyword decide when a segment is one nothing ranks', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/photos/sunset/small.jpg?v=2', type: 'image/jpeg' },
        { url: 'https://example.com/photos/sunset', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/photos/sunset']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should prefer the no-query url when colliding variants have no size to compare', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/cover.jpg?v=2', type: 'image/jpeg' },
        { url: 'https://example.com/cover.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/cover.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should collapse an image behind a proxy prefix using matchUrlFn', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://cdn.example.org/proxy/example.com/cover.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/cover.jpg', type: 'image/jpeg' },
      ]
      const context: TransformContext = {
        ...baseContext,
        cleanUrlFn: (url) => url,
        matchUrlFn: (url) => {
          return url === 'https://cdn.example.org/proxy/example.com/cover.jpg'
            ? 'https://example.com/cover.jpg'
            : url
        },
      }
      const expected = ['https://cdn.example.org/proxy/example.com/cover.jpg']

      expect(prepareUrls(enclosures, context)).toEqual(expected)
    })

    it('should keep distinct images that differ by path', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/a/photo.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/b/photo.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/a/photo.jpg', 'https://example.com/b/photo.jpg']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })
  })

  describe('media groups', () => {
    it('should pick the rendition the group flags as default', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/clip-360.mp4',
          type: 'video/mp4',
          height: 360,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-720.mp4',
          type: 'video/mp4',
          height: 720,
          isDefault: true,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-720.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should pick the video over an audio rendition the group flags as default', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/clip-audio.mp4',
          type: 'audio/mp4',
          medium: 'video',
          height: 0,
          length: 246638730,
          isDefault: true,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          medium: 'video',
          height: 1080,
          length: 2057945466,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-144.mp4',
          type: 'video/mp4',
          medium: 'video',
          height: 144,
          length: 196993669,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should pick the flagged rendition over a larger one of the same kind', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-720.mp4',
          type: 'video/mp4',
          height: 720,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-720.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should pick the largest rendition of a group that states both dimensions', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/clip-portrait.mp4',
          type: 'video/mp4',
          width: 608,
          height: 1080,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-landscape.mp4',
          type: 'video/mp4',
          width: 1280,
          height: 720,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-landscape.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should pick the tallest rendition of a group that states no width', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          groupIndex: 0,
        },
        { url: 'https://example.com/clip-360.mp4', type: 'video/mp4', height: 360, groupIndex: 0 },
      ]
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should keep the flagged audio of a group that carries no video', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/ep-320.mp3',
          type: 'audio/mpeg',
          length: 40000000,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/ep-64.mp3',
          type: 'audio/mpeg',
          length: 8000000,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/ep-64.mp3']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should pick the largest rendition of a group without a default', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/clip-360.mp4',
          type: 'video/mp4',
          height: 360,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip-720.mp4',
          type: 'video/mp4',
          height: 720,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    // A talk shipped at four sizes of one mp4 states no dimensions at all, so area ties at zero
    // for every rendition and the first listed is the smallest copy.
    it('should pick the largest file when the renditions state no size', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/talk-64k.mp4',
          type: 'video/mp4',
          length: 8161944,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/talk-450k.mp4',
          type: 'video/mp4',
          length: 56289631,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/talk-180k.mp4',
          type: 'video/mp4',
          length: 22631808,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/talk-450k.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    // A group holds the video and its poster, and the poster is the bigger picture of the two.
    it('should pick the video over a poster listed first', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/poster.jpg',
          medium: 'image',
          height: 1080,
          groupIndex: 0,
        },
        {
          url: 'https://example.com/clip.mp4',
          type: 'video/mp4',
          height: 360,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should pick the audio over an image in a group that carries no video', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://example.com/cover.jpg',
          medium: 'image',
          height: 1400,
          groupIndex: 0,
        },
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg', groupIndex: 0 },
      ]
      const expected = ['https://example.com/episode.mp3']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    // A stream manifest names no medium and no media type, so nothing about it says it plays.
    it('should pick the video over a manifest listed first', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/clip.m3u8', type: 'application/x-mpegurl', groupIndex: 0 },
        { url: 'https://example.com/clip.mp4', type: 'video/mp4', groupIndex: 0 },
      ]
      const expected = ['https://example.com/clip.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should leave an enclosure with no url beside a group alone', () => {
      const enclosures: Array<Enclosure> = [
        { type: 'audio/mpeg' },
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const expected = [undefined, 'https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should fold an ungrouped enclosure naming a group member into the group', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4' },
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should fold an ungrouped enclosure listed after its group member', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          isDefault: true,
          groupIndex: 0,
        },
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4' },
      ]
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should fold on the cleaned url', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/clip-720.mp4?utm_source=feed', type: 'video/mp4' },
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const context: TransformContext = {
        ...baseContext,
        cleanUrlFn: (url) => url.split('?')[0],
      }
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures, context)).toEqual(expected)
    })

    it('should fold an ungrouped enclosure naming a group member over another scheme', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'http://example.com/clip-720.mp4', type: 'video/mp4' },
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should fold an ungrouped enclosure naming a group member with a media fragment', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/clip-720.mp4#t=5', type: 'video/mp4' },
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should fold an ungrouped enclosure behind a measurement prefix using matchUrlFn', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://media.blubrry.com/example_show/example.com/clip-720.mp4',
          type: 'video/mp4',
        },
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          isDefault: true,
          groupIndex: 0,
        },
      ]
      const context: TransformContext = {
        ...baseContext,
        cleanUrlFn: (url) => url,
        matchUrlFn: (url) => {
          return url === 'https://media.blubrry.com/example_show/example.com/clip-720.mp4'
            ? 'https://example.com/clip-720.mp4'
            : url
        },
      }
      const expected = ['https://example.com/clip-1080.mp4']

      expect(prepareUrls(enclosures, context)).toEqual(expected)
    })

    it('should keep an ungrouped player page naming another document by its hash', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://e.issuu.com/embed.html#333333/444444' },
        { url: 'https://e.issuu.com/embed.html#111111/222222', groupIndex: 0 },
      ]
      const expected = [
        'https://e.issuu.com/embed.html#333333/444444',
        'https://e.issuu.com/embed.html#111111/222222',
      ]

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should drop a group whose renditions have no url', () => {
      const enclosures: Array<Enclosure> = [
        { type: 'video/mp4', height: 720, groupIndex: 0 },
        { type: 'video/mp4', height: 1080, isDefault: true, groupIndex: 0 },
      ]
      const expected: Array<Enclosure> = []

      expect(prepare(enclosures)).toEqual(expected)
    })

    it('should keep a group where its first rendition stood', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://example.com/clip-720.mp4', type: 'video/mp4', height: 720, groupIndex: 0 },
        { url: 'https://example.com/episode.mp3', type: 'audio/mpeg' },
        {
          url: 'https://example.com/clip-1080.mp4',
          type: 'video/mp4',
          height: 1080,
          groupIndex: 0,
        },
      ]
      const expected = ['https://example.com/clip-1080.mp4', 'https://example.com/episode.mp3']

      expect(prepareUrls(enclosures)).toEqual(expected)
    })
  })

  describe('player pages', () => {
    it('should merge a player page with its media file into one enclosure', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3' },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        {
          url: 'https://example.com/ep.mp3',
          type: 'audio/mpeg',
          playerUrl: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3',
        },
      ]

      expect(prepare(enclosures)).toEqual(expected)
    })

    it('should fill missing display size from the player page and keep the file metadata', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://player.example.com/embed?file=https://example.com/ep.mp3', height: 165 },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg', duration: 843 },
      ]
      const expected = [
        {
          url: 'https://example.com/ep.mp3',
          type: 'audio/mpeg',
          duration: 843,
          height: 165,
          playerUrl: 'https://player.example.com/embed?file=https://example.com/ep.mp3',
        },
      ]

      expect(prepare(enclosures)).toEqual(expected)
    })

    it('should not merge a file entry into a player page with a different nested url', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fother.mp3' },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fother.mp3',
        'https://example.com/ep.mp3',
      ]

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should parse a playerEmbed enclosure and merge it with its media file', () => {
      const enclosures: Array<Enclosure> = [
        {
          playerEmbed:
            '<iframe src="https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3&amp;modern=1" scrolling="no" width="100%" height="165"></iframe>',
        },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        {
          url: 'https://example.com/ep.mp3',
          type: 'audio/mpeg',
          height: 165,
          playerUrl:
            'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3&modern=1',
        },
      ]

      expect(prepare(enclosures)).toEqual(expected)
    })

    // A hidden or lazy player frame declares a zero, which is not a height to reserve.
    it('should ignore a zero the player frame declares', () => {
      const enclosures: Array<Enclosure> = [
        {
          playerEmbed:
            '<iframe src="https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3" width="0" height="0"></iframe>',
        },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        {
          url: 'https://example.com/ep.mp3',
          type: 'audio/mpeg',
          playerUrl: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3',
        },
      ]

      expect(prepare(enclosures)).toEqual(expected)
    })

    it('should read the frame of a playerEmbed enclosure whose own url the resolver refuses', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'mailto:show@example.com',
          playerEmbed: '<iframe src="https://player.example.com/one"></iframe>',
        },
      ]
      const expected: Array<Enclosure> = [{ url: 'https://player.example.com/one' }]

      expect(prepare(enclosures)).toEqual(expected)
    })

    it('should drop a playerEmbed enclosure without an iframe src', () => {
      const enclosures: Array<Enclosure> = [
        { playerEmbed: '<p>player</p>' },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        {},
        {
          url: 'https://example.com/ep.mp3',
          type: 'audio/mpeg',
        },
      ]

      expect(prepare(enclosures)).toEqual(expected)
    })

    it('should merge a player page naming its media file over another scheme', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://player.example.com/?media_url=http%3A%2F%2Fexample.com%2Fep.mp3' },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        {
          url: 'https://example.com/ep.mp3',
          type: 'audio/mpeg',
          playerUrl: 'https://player.example.com/?media_url=http%3A%2F%2Fexample.com%2Fep.mp3',
        },
      ]

      expect(prepare(enclosures)).toEqual(expected)
    })

    it('should merge a player page with its media file behind a measurement prefix using matchUrlFn', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3' },
        { url: 'https://media.blubrry.com/example_show/example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const context: TransformContext = {
        ...baseContext,
        cleanUrlFn: (url) => url,
        matchUrlFn: (url) => {
          return url === 'https://media.blubrry.com/example_show/example.com/ep.mp3'
            ? 'https://example.com/ep.mp3'
            : url
        },
      }
      const expected = [
        {
          url: 'https://media.blubrry.com/example_show/example.com/ep.mp3',
          type: 'audio/mpeg',
          playerUrl: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3',
        },
      ]

      expect(prepare(enclosures, context)).toEqual(expected)
    })

    it('should not merge a player page whose nested url names a part by its hash', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3%23part-2',
        },
        { url: 'https://example.com/ep.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3%23part-2',
        'https://example.com/ep.mp3',
      ]

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should merge using cleanUrlFn-normalized urls', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3' },
        { url: 'https://example.com/ep.mp3?utm_source=feed', type: 'audio/mpeg' },
      ]
      const context: TransformContext = {
        ...baseContext,
        cleanUrlFn: (url) => url.split('?')[0],
      }
      const expected = [
        {
          url: 'https://example.com/ep.mp3?utm_source=feed',
          type: 'audio/mpeg',
          playerUrl: 'https://player.example.com/?media_url=https%3A%2F%2Fexample.com%2Fep.mp3',
        },
      ]

      expect(prepare(enclosures, context)).toEqual(expected)
    })
  })

  describe('urls the matcher drops', () => {
    const context: TransformContext = { ...baseContext, matchUrlFn: () => '' }

    it('should keep two images whose match form is empty', () => {
      const value: Array<Enclosure> = [
        { url: 'https://example.com/one.jpg', type: 'image/jpeg' },
        { url: 'https://example.com/two.jpg', type: 'image/jpeg' },
      ]
      const expected = ['https://example.com/one.jpg', 'https://example.com/two.jpg']

      expect(prepareUrls(value, context)).toEqual(expected)
    })

    it('should keep a file beside a group whose match form is empty', () => {
      const value: Array<Enclosure> = [
        { url: 'https://example.com/one.mp3', type: 'audio/mpeg' },
        { url: 'https://example.com/two.mp3', type: 'audio/mpeg', groupIndex: 0 },
      ]
      const expected = ['https://example.com/one.mp3', 'https://example.com/two.mp3']

      expect(prepareUrls(value, context)).toEqual(expected)
    })

    it('should keep a file beside a player page whose match form is empty', () => {
      const value: Array<Enclosure> = [
        { url: 'https://example.com/one.mp3', type: 'audio/mpeg' },
        { url: 'https://player.example.com/?media_url=https://example.com/two.mp3' },
      ]
      const expected = [
        'https://example.com/one.mp3',
        'https://player.example.com/?media_url=https://example.com/two.mp3',
      ]

      expect(prepareUrls(value, context)).toEqual(expected)
    })
  })

  describe('feed damage', () => {
    it('should repair a JSON-escaped ampersand left as text', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://player.vimeo.com/progressive_redirect/playback/1209489815/rendition/1080p/file.mp4%20%281080p%29.mp4?loc=externalu0026signature=f3616a9a5cf44e2616767975cfed0346ff7f7d46ec1067b253ec760b52a6f1d9',
          type: 'video/mp4',
        },
      ]
      const expected = [
        'https://player.vimeo.com/progressive_redirect/playback/1209489815/rendition/1080p/file.mp4%20%281080p%29.mp4?loc=external&signature=f3616a9a5cf44e2616767975cfed0346ff7f7d46ec1067b253ec760b52a6f1d9',
      ]

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should repair a JSON-escaped ampersand entity left as text', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://player.vimeo.com/progressive_redirect/playback/1132017512/rendition/2160p/file.mp4%20%282160p%29.mp4?loc=externalu0026amplog_user=0u0026ampsignature=476dd7d17e6015c5d055836463d852e11cc88d6ea67bc13d22ee5f7159781949',
          type: 'video/mp4',
        },
      ]
      const expected = [
        'https://player.vimeo.com/progressive_redirect/playback/1132017512/rendition/2160p/file.mp4%20%282160p%29.mp4?loc=external&log_user=0&signature=476dd7d17e6015c5d055836463d852e11cc88d6ea67bc13d22ee5f7159781949',
      ]

      expect(prepareUrls(enclosures)).toEqual(expected)
    })

    it('should keep the text u0026 in a file name', () => {
      const enclosures: Array<Enclosure> = [
        {
          url: 'https://cdn.dbolical.com/cache/videos/mods/1/38/37596/encode_mp4/firing-sounds-and-bullet-tracers-u0026-ralsei.mp4',
          type: 'video/mp4',
        },
      ]
      const expected = [
        'https://cdn.dbolical.com/cache/videos/mods/1/38/37596/encode_mp4/firing-sounds-and-bullet-tracers-u0026-ralsei.mp4',
      ]

      expect(prepareUrls(enclosures)).toEqual(expected)
    })
  })

  describe('a player page naming its file by a path', () => {
    it('should merge the page with the file on its own host', () => {
      const enclosures: Array<Enclosure> = [
        { url: 'https://player.example.com/?media_url=/media/episode.mp3' },
        { url: 'https://player.example.com/media/episode.mp3', type: 'audio/mpeg' },
      ]
      const expected = [
        {
          url: 'https://player.example.com/media/episode.mp3',
          type: 'audio/mpeg',
          playerUrl: 'https://player.example.com/?media_url=/media/episode.mp3',
        },
      ]

      expect(prepare(enclosures)).toEqual(expected)
    })
  })
})

describe('isEnclosureKind', () => {
  it('should read the kind from the type when the medium disagrees', () => {
    const enclosure: Enclosure = { type: 'audio/mp4', medium: 'video' }

    expect(isEnclosureKind(enclosure, 'audio')).toBe(true)
    expect(isEnclosureKind(enclosure, 'video')).toBe(false)
  })

  it('should read the kind from the type when the medium disagrees the other way', () => {
    const enclosure: Enclosure = { type: 'video/mp4', medium: 'audio' }

    expect(isEnclosureKind(enclosure, 'video')).toBe(true)
    expect(isEnclosureKind(enclosure, 'audio')).toBe(false)
  })

  it('should read the kind from the medium when the type names none', () => {
    expect(isEnclosureKind({ type: 'application/x-mpegURL', medium: 'video' }, 'video')).toBe(true)
    expect(isEnclosureKind({ type: 'text/html', medium: 'video' }, 'video')).toBe(true)
    expect(isEnclosureKind({ type: 'application/octet-stream', medium: 'audio' }, 'audio')).toBe(
      true,
    )
  })

  it('should read the kind from the medium when the enclosure states no type', () => {
    expect(isEnclosureKind({ medium: 'image' }, 'image')).toBe(true)
    expect(isEnclosureKind({ medium: 'image' }, 'video')).toBe(false)
  })

  it('should read the kind from the type when the enclosure states no medium', () => {
    expect(isEnclosureKind({ type: 'image/jpeg' }, 'image')).toBe(true)
    expect(isEnclosureKind({ type: 'audio/mpeg' }, 'audio')).toBe(true)
  })

  it('should read the kind from the file when neither the type nor the medium names one', () => {
    const audio: Enclosure = { url: 'https://example.com/episode.mp3' }
    const video: Enclosure = { url: 'https://example.com/clip.mp4', type: 'video' }
    const image: Enclosure = { url: 'https://example.com/photo.jpg?w=644', type: 'img/jpeg' }

    expect(isEnclosureKind(audio, 'audio')).toBe(true)
    expect(isEnclosureKind(video, 'video')).toBe(true)
    expect(isEnclosureKind(image, 'image')).toBe(true)
    expect(isEnclosureKind(image, 'audio')).toBe(false)
  })

  it('should read the kind from the medium when the file names another', () => {
    const enclosure: Enclosure = { url: 'https://example.com/clip.mp4', medium: 'audio' }

    expect(isEnclosureKind(enclosure, 'audio')).toBe(true)
    expect(isEnclosureKind(enclosure, 'video')).toBe(false)
  })

  it('should report no kind for a wiki page about a file', () => {
    const enclosure: Enclosure = { url: 'https://commons.wikimedia.org/wiki/File:Example.jpg' }

    expect(isEnclosureKind(enclosure, 'image')).toBe(false)
  })

  it('should report no kind for a file name in the query', () => {
    const enclosure: Enclosure = { url: 'https://example.com/view?file=photo.jpg' }

    expect(isEnclosureKind(enclosure, 'image')).toBe(false)
  })

  it('should report no kind when the enclosure states neither', () => {
    expect(isEnclosureKind({}, 'audio')).toBe(false)
    expect(isEnclosureKind({}, 'video')).toBe(false)
    expect(isEnclosureKind({}, 'image')).toBe(false)
  })
})

describeForEachParser('buildMediaFingerprint', (parseHtml) => {
  const getElement = (value: string): Element => {
    const element = parseHtml(value).body.firstElementChild

    if (!element) {
      throw new Error(`No element in fixture: ${value}.`)
    }

    return element
  }

  it('should key a media file by the url the matcher repairs', () => {
    const value = getElement('<audio src="https://example.com/track.mp3&t=1"></audio>')
    const context: TransformContext = { ...baseContext, matchUrlFn: fixMalformedQuery }
    const expected = 'example.com/track.mp3?t=1'

    expect(buildMediaFingerprint(value, context)).toBe(expected)
  })

  it('should key an image rendition like the original image', () => {
    const value1 = getElement('<img src="https://example.com/uploads/photo-300x200.jpg">')
    const value2 = getElement('<img src="https://example.com/uploads/photo.jpg">')

    expect(buildMediaFingerprint(value1)).toBe(buildMediaFingerprint(value2))
  })

  it('should drop the query of an image', () => {
    const value1 = getElement('<img src="https://example.com/uploads/photo.jpg?w=300">')
    const value2 = getElement('<img src="https://example.com/uploads/photo.jpg">')

    expect(buildMediaFingerprint(value1)).toBe(buildMediaFingerprint(value2))
  })

  it('should keep the query that tells podcast proxy episodes apart', () => {
    const value1 = getElement('<audio src="https://example.com/play.mp3?url=episode-1"></audio>')
    const value2 = getElement('<audio src="https://example.com/play.mp3?url=episode-2"></audio>')

    expect(buildMediaFingerprint(value1)).not.toBe(buildMediaFingerprint(value2))
  })

  it('should key an embed placeholder by its source', () => {
    const value = getElement('<div data-embed-src="https://www.youtube.com/embed/abc123"></div>')

    expect(buildMediaFingerprint(value)).toBe('youtube.com/embed/abc123')
  })

  it('should clean the url of a media file', () => {
    const value = getElement('<video src="https://example.com/clip.mp4?utm_source=feed"></video>')
    const cleanUrlFn = (url: string) => url.split('?')[0]

    expect(buildMediaFingerprint(value, { ...baseContext, cleanUrlFn })).toBe(
      'example.com/clip.mp4',
    )
  })

  it('should key a media file the same over http and https', () => {
    const value1 = getElement(
      '<audio src="http://archive.org/download/Episode14LegoArt/Episode%2014%20Lego%20Art.mp3"></audio>',
    )
    const value2 = getElement(
      '<source src="https://archive.org/download/Episode14LegoArt/Episode%2014%20Lego%20Art.mp3">',
    )

    expect(buildMediaFingerprint(value1)).toBe(buildMediaFingerprint(value2))
  })

  it('should key a media file the same with and without a media fragment', () => {
    const value1 = getElement(
      '<video src="https://www.example.org/wp-content/uploads/2025/05/Station-Platform-Heating-1.3x.mp4"></video>',
    )
    const value2 = getElement(
      '<source src="https://www.example.org/wp-content/uploads/2025/05/Station-Platform-Heating-1.3x.mp4#t=5">',
    )

    expect(buildMediaFingerprint(value1)).toBe(buildMediaFingerprint(value2))
  })

  it('should key a media file the same whatever its hash', () => {
    const value1 = getElement('<audio src="https://cdn.example.org/episodes/42.mp3"></audio>')
    const value2 = getElement('<source src="https://cdn.example.org/episodes/42.mp3#chapter-2">')

    expect(buildMediaFingerprint(value1)).toBe(buildMediaFingerprint(value2))
  })

  it('should key two embeds that differ only by their hash apart', () => {
    const value1 = getElement(
      '<div data-embed-src="https://e.issuu.com/embed.html#111111/222222"></div>',
    )
    const value2 = getElement(
      '<div data-embed-src="https://e.issuu.com/embed.html#333333/444444"></div>',
    )

    expect(buildMediaFingerprint(value1)).not.toBe(buildMediaFingerprint(value2))
  })

  it('should key a media file the same with and without www', () => {
    const value1 = getElement(
      '<audio src="http://www.example.org/wp-content/uploads/2018/07/%D8%A7%D9%85%DB%8C%D9%86-%D8%AD%DB%8C%D8%A7%DB%8C%DB%8C.mp3"></audio>',
    )
    const value2 = getElement(
      '<source src="https://example.org/wp-content/uploads/2018/07/%D8%A7%D9%85%DB%8C%D9%86-%D8%AD%DB%8C%D8%A7%DB%8C%DB%8C.mp3">',
    )

    expect(buildMediaFingerprint(value1)).toBe(buildMediaFingerprint(value2))
  })

  it('should keep the query that tells two playlists apart', () => {
    const value1 = getElement(
      '<div data-embed-src="https://www.youtube.com/embed/videoseries?list=OLAK5uy_nsps_H4gEjwaNQ0rbSQjemMeFLqxFAQ4s"></div>',
    )
    const value2 = getElement(
      '<div data-embed-src="https://www.youtube.com/embed/videoseries?list=OLAK5uy_m7PeZhZWRDY_-s1WhTtUasNNSFYyWVEAQ"></div>',
    )

    expect(buildMediaFingerprint(value1)).not.toBe(buildMediaFingerprint(value2))
  })

  it('should return an empty key for an element without a url', () => {
    const value = getElement('<video></video>')

    expect(buildMediaFingerprint(value)).toBe('')
  })
})
