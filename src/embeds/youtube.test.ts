import { describe, expect, it } from 'bun:test'
import type { EmbedResolverResult } from '../types.js'
import {
  baseContext,
  carrierUrl,
  describeForEachParser,
  html,
  resolverExtractor,
} from '../utils/tests.js'
import { matchUrl } from '../utils/widgets.js'
import {
  composeEmbedUrl,
  composeThumbnailUrl,
  extractVideoId,
  hosts,
  isVideoId,
  readThumbnailVideoId,
  readYoutubeEmbedSrc,
  youtubeAmpEmbedResolver,
  youtubeFc2EmbedResolver,
  youtubeFrontendEmbedResolver,
  youtubeIframeEmbedResolver,
  youtubeLiteEmbedResolver,
  youtubeMetasliderEmbedResolver,
  youtubeResolveEmbed,
} from './youtube.js'

const watchOffsetCases: Array<[string, string]> = [
  ['90', '90'],
  ['90s', '90'],
  ['1m30s', '90'],
  ['1h2m3s', '3723'],
  ['1:02:03', '3723'],
]

// Every url spelling that names a single video, current and legacy. All extract the same id,
// so a deleted row is a format that silently lost support.
const videoUrls = [
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf',
  // Whitespace around a value is trimmed.
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ%20',
  // The path spelling of the watch page.
  'https://www.youtube.com/watch/dQw4w9WgXcQ',
  'https://www.youtube.com/watch?vi=dQw4w9WgXcQ',
  'https://www.youtube.com/watch_popup?v=dQw4w9WgXcQ',
  'https://youtu.be/dQw4w9WgXcQ',
  'https://www.youtu.be/dQw4w9WgXcQ',
  'https://www.youtube.com/shorts/dQw4w9WgXcQ',
  'https://www.youtube.com/shorts/dQw4w9WgXcQ?si=abc',
  'https://www.youtube.com/live/dQw4w9WgXcQ',
  'https://www.youtube.com/embed/dQw4w9WgXcQ',
  // Authoring mistakes: YouTube serves a player page for both but cues nothing.
  'https://www.youtube.com/embed/watch?v=dQw4w9WgXcQ',
  'https://www.youtube.com/embed/shorts/dQw4w9WgXcQ',
  // The Flash-era player path, with the era's `&`-and-no-`?` parameter spelling, and its
  // googleapis host still shipped by Blogger feeds.
  'http://www.youtube.com/v/dQw4w9WgXcQ',
  'http://www.youtube.com/v/dQw4w9WgXcQ&hl=en_US&fs=1&',
  'http://youtube.googleapis.com/v/dQw4w9WgXcQ&hl=en_US',
  // The /e/ embed and /w/ watch aliases of the same era, and the old /video/ share url.
  'http://www.youtube.com/e/dQw4w9WgXcQ',
  'http://www.youtube.com/w/dQw4w9WgXcQ',
  'http://www.youtube.com/video/dQw4w9WgXcQ',
  // The Flash-era chromeless player endpoints, carrying the id as `video_id`.
  'http://www.youtube.com/apiplayer?video_id=dQw4w9WgXcQ&version=3',
  'http://www.youtube.com/get_video_info?video_id=dQw4w9WgXcQ&el=embedded',
  // The 2010 AJAX site and its profile grids kept the id in the fragment.
  'http://www.youtube.com/watch#!v=dQw4w9WgXcQ&feature=related',
  'http://www.youtube.com/user/SomeUser#p/u/1/dQw4w9WgXcQ',
  'http://www.youtube.com/user/SomeUser#p/a/u/0/dQw4w9WgXcQ',
  'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://youtube.com/watch?v=dQw4w9WgXcQ',
  // A page builder keeps the url inside a JSON payload that no url pass rewrites, so the
  // protocol-relative spelling arrives exactly as the publisher wrote it.
  '//www.youtube.com/watch?v=dQw4w9WgXcQ',
  // The stray quote Steam news leaks into embed srcs.
  'https://www.youtube-nocookie.com/embed/"dQw4w9WgXcQ?fs=1&rel=0',
  // The slash a share link carries before the id, which YouTube collapses.
  'https://youtube.com/watch?v=/dQw4w9WgXcQ',
  'https://youtube.com/watch?v=/dQw4w9WgXcQ?feature=share',
]

describe('extractVideoId', () => {
  it.each(videoUrls)('should extract the id from %s', (value) => {
    expect(extractVideoId(carrierUrl(value, hosts))).toBe('dQw4w9WgXcQ')
  })

  it('should return undefined with no url', () => {
    expect(extractVideoId(undefined)).toBeUndefined()
  })

  it('should reject video id with unsafe characters', () => {
    const value = 'https://www.youtube.com/watch?v=<script>alert(1)</script>'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should return undefined for shorts url with no id', () => {
    const value = 'https://www.youtube.com/shorts/'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should return undefined for embed url with no id', () => {
    const value = 'https://www.youtube.com/embed/'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should return undefined for playlist url', () => {
    const value = 'https://www.youtube.com/playlist?list=PLrAXtmErZgOe'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should return undefined for channel url', () => {
    const value = 'https://www.youtube.com/@channel'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  // These endpoints name the video in the query. `/watch_popup/{id}` answers 303 to a different
  // video, and the other two answer 404.
  const pathSpellingUrls: Array<string> = [
    'https://www.youtube.com/watch_popup/dQw4w9WgXcQ',
    'http://www.youtube.com/apiplayer/dQw4w9WgXcQ',
    'http://www.youtube.com/get_video_info/dQw4w9WgXcQ',
  ]

  it.each(pathSpellingUrls)('should return undefined for the path spelling %s', (value) => {
    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  // Every 2010 AJAX url puts the video first in the fragment.
  it('should return undefined for a hashbang naming the video after another parameter', () => {
    const value = 'http://www.youtube.com/watch#!feature=related&v=dQw4w9WgXcQ'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  // The 16-char segment is a legacy playlist id, so the grid link names no video.
  it('should return undefined for a profile-grid playlist link with no video id', () => {
    const value = 'http://www.youtube.com/user/SomeUser#p/c/C791A17F9108460C'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should extract a profile-grid video id carrying an underscore', () => {
    const value = 'http://www.youtube.com/user/SomeUser#p/u/1/hT_nvWreIhg'

    expect(extractVideoId(carrierUrl(value, hosts))).toBe('hT_nvWreIhg')
  })

  it('should extract a profile-grid video id carrying a hyphen', () => {
    const value = 'http://www.youtube.com/user/SomeUser#p/u/1/e-ORhEE9VVg'

    expect(extractVideoId(carrierUrl(value, hosts))).toBe('e-ORhEE9VVg')
  })

  it('should reject id shorter than 11 chars', () => {
    const value = 'https://www.youtube.com/watch?v=abc123'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should reject id longer than 11 chars', () => {
    const value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQextra'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should reject the videoseries playlist path-word', () => {
    const value = 'https://www.youtube.com/embed/videoseries?list=PLabc123'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should reject the live_stream channel path-word', () => {
    const value = 'https://www.youtube.com/embed/live_stream?channel=UCabc123'

    expect(extractVideoId(carrierUrl(value, hosts))).toBeUndefined()
  })
})

describe('readYoutubeEmbedSrc', () => {
  describe('happy paths', () => {
    it('should carry the share link offset into the player url', () => {
      const value = 'https://youtu.be/QeVsMPBbBhY?si=DzWjantVNcWOd7kn&t=260'
      const expected = 'https://www.youtube.com/embed/QeVsMPBbBhY?start=260'

      expect(readYoutubeEmbedSrc(value, baseContext)).toBe(expected)
    })

    // Constructed: the transforms reading urls here get no repair from the resolver factory.
    it('should drop a slash closing a value in a glued Flash query', () => {
      const value = 'http://www.youtube.com/v/dQw4w9WgXcQ&hl=en_US&start=30/'
      const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=30'

      expect(readYoutubeEmbedSrc(value, baseContext)).toBe(expected)
    })

    it('should build the playlist player from a playlist page, as the resolver does', () => {
      const value = 'https://youtube.com/playlist?list=PL2ISb9UZjIYjfWzI7qiacTvVu09-Z0Wxr'
      const expected =
        'https://www.youtube.com/embed/videoseries?list=PL2ISb9UZjIYjfWzI7qiacTvVu09-Z0Wxr'

      expect(readYoutubeEmbedSrc(value, baseContext)).toBe(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a youtube url that names no video', () => {
      const value = 'https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw'

      expect(readYoutubeEmbedSrc(value, baseContext)).toBeUndefined()
    })

    it('should ignore a foreign host carrying a video path', () => {
      const value = 'https://evil.test/watch?v=QeVsMPBbBhY'

      expect(readYoutubeEmbedSrc(value, baseContext)).toBeUndefined()
    })
  })
})

describe('youtubeResolveEmbed', () => {
  it('should resolve youtube watch url', () => {
    const value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should resolve youtube embed url', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should preserve the start offset', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=90'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=90',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should carry a share link offset over as the start', () => {
    const value = 'https://youtu.be/dQw4w9WgXcQ?t=42'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=42',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it.each(watchOffsetCases)('should read the offset t=%s as %s seconds', (t, start) => {
    const value = `https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=${t}`
    const expected = `https://www.youtube.com/embed/dQw4w9WgXcQ?start=${start}`
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should let a stated start win over the watch link offset', () => {
    const value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&start=10&t=42'
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=10'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should ignore a watch link offset that is not a duration', () => {
    const value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=abc'
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should ignore a watch link offset with a trailing word', () => {
    const value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90x'
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should ignore a watch link offset with a leading word', () => {
    const value = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=x90'
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should ignore a clock offset with a trailing word', () => {
    const value = 'https://www.youtube.com/embed/vy9FEjsBVvY#t=24:09x'
    const expected = 'https://www.youtube.com/embed/vy9FEjsBVvY'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should ignore a clock offset with a leading word', () => {
    const value = 'https://www.youtube.com/embed/vy9FEjsBVvY#t=x24:09'
    const expected = 'https://www.youtube.com/embed/vy9FEjsBVvY'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should carry the offset the Flash-era path spelling leaves after the id', () => {
    const value = 'http://www.youtube.com/embed/OgiAa5Xi6ok&t=6s'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'OgiAa5Xi6ok',
      src: 'https://www.youtube.com/embed/OgiAa5Xi6ok?start=6',
      url: 'https://www.youtube.com/watch?v=OgiAa5Xi6ok',
      thumbnail: 'https://i.ytimg.com/vi/OgiAa5Xi6ok/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should read the query after a name the Flash-era path spelling leaves after the id', () => {
    const value = 'https://www.youtube.com/embed/OgiAa5Xi6ok&t?start=30'
    const expected = 'https://www.youtube.com/embed/OgiAa5Xi6ok?start=30'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should carry a fragment offset over as the start', () => {
    const value = 'https://www.youtube.com/embed/1sJnSoSb_SE#t=220'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: '1sJnSoSb_SE',
      src: 'https://www.youtube.com/embed/1sJnSoSb_SE?start=220',
      url: 'https://www.youtube.com/watch?v=1sJnSoSb_SE',
      thumbnail: 'https://i.ytimg.com/vi/1sJnSoSb_SE/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should read a fragment offset spelled in minutes and seconds', () => {
    const value = 'http://www.youtube.com/embed/7gkKkXopPB8#t=54m11s'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: '7gkKkXopPB8',
      src: 'https://www.youtube.com/embed/7gkKkXopPB8?start=3251',
      url: 'https://www.youtube.com/watch?v=7gkKkXopPB8',
      thumbnail: 'https://i.ytimg.com/vi/7gkKkXopPB8/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should read a fragment offset spelled as a clock', () => {
    const value = 'https://www.youtube.com/embed/vy9FEjsBVvY#t=24:09'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'vy9FEjsBVvY',
      src: 'https://www.youtube.com/embed/vy9FEjsBVvY?start=1449',
      url: 'https://www.youtube.com/watch?v=vy9FEjsBVvY',
      thumbnail: 'https://i.ytimg.com/vi/vy9FEjsBVvY/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should read a fragment offset with a query glued after it', () => {
    const value = 'https://www.youtube.com/embed/0813gcZ1Uw8#t=98?wmode=opaque'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: '0813gcZ1Uw8',
      src: 'https://www.youtube.com/embed/0813gcZ1Uw8?start=98',
      url: 'https://www.youtube.com/watch?v=0813gcZ1Uw8',
      thumbnail: 'https://i.ytimg.com/vi/0813gcZ1Uw8/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should read a fragment offset with a space before the glued query', () => {
    const value = 'https://www.youtube.com/embed/JOKhbv58_Ss#t=35m58s ?wmode=opaque'
    const expected = 'https://www.youtube.com/embed/JOKhbv58_Ss?start=2158'
    const src = youtubeResolveEmbed(carrierUrl(value, hosts))?.src

    expect(src).toBe(expected)
  })

  it('should preserve the playlist and its position', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ?list=PLabc123&index=4'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?list=PLabc123&index=4',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should preserve both halves of a clip', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ?clip=Ug1x&clipt=EIDh'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?clip=Ug1x&clipt=EIDh',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should drop player and tracking parameters', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ?si=abc&autoplay=1&rel=0'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should resolve youtu.be short url', () => {
    const value = 'https://youtu.be/dQw4w9WgXcQ'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should resolve youtube-nocookie embed url', () => {
    const value = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should preserve the self-loop playlist pair', () => {
    const value = 'https://www.youtube.com/embed/dQw4w9WgXcQ?loop=1&playlist=dQw4w9WgXcQ'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?playlist=dQw4w9WgXcQ&loop=1',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  // Every spelling of a playlist embed: the videoseries path word, the bare embed path some
  // WordPress plugins emit, and the nocookie host. All resolve to the same posterless
  // placeholder, so a deleted row is a spelling that silently lost support.
  const playlistUrls = [
    'https://www.youtube.com/embed/videoseries?list=PLabc123',
    'https://www.youtube.com/embed/?list=PLabc123',
    'https://www.youtube.com/embed/?listType=playlist&list=PLabc123',
    'https://www.youtube.com/embed?listType=playlist&list=PLabc123',
    'https://www.youtube-nocookie.com/embed/videoseries?list=PLabc123',
  ]

  it.each(playlistUrls)('should resolve %s to the playlist embed, posterless', (value) => {
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'playlist/PLabc123',
      src: 'https://www.youtube.com/embed/videoseries?list=PLabc123',
      url: 'https://www.youtube.com/playlist?list=PLabc123',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  const playlistRouteUrls = [
    'https://www.youtube.com/embed/playlist?list=PLS6tnpTr39sEdnMYtNP3U3C2AsQZycEyP',
    'https://www.youtube-nocookie.com/embed/playlist?list=PLS6tnpTr39sEdnMYtNP3U3C2AsQZycEyP',
  ]

  it.each(playlistRouteUrls)('should rebuild %s onto the videoseries embed', (value) => {
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'playlist/PLS6tnpTr39sEdnMYtNP3U3C2AsQZycEyP',
      src: 'https://www.youtube.com/embed/videoseries?list=PLS6tnpTr39sEdnMYtNP3U3C2AsQZycEyP',
      url: 'https://www.youtube.com/playlist?list=PLS6tnpTr39sEdnMYtNP3U3C2AsQZycEyP',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should resolve a user_uploads embed to the channel uploads, posterless', () => {
    const value = 'https://www.youtube.com/embed?listType=user_uploads&list=SomeUser'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'user/SomeUser',
      src: 'https://www.youtube.com/embed?listType=user_uploads&list=SomeUser',
      url: 'https://www.youtube.com/user/SomeUser',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should resolve a live_stream channel embed, posterless', () => {
    const value = 'https://www.youtube.com/embed/live_stream?channel=UCabc123'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'channel/UCabc123',
      src: 'https://www.youtube.com/embed/live_stream?channel=UCabc123',
      url: 'https://www.youtube.com/channel/UCabc123',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  // One id is legal in all three collection spaces, and enrichment receives the provider and the
  // id alone: unqualified, `PBS` names a playlist, a channel and a legacy username at once. The
  // whole result of each kind is pinned by the three cases above, so this one asserts the keys.
  it('should key the three collection kinds apart when one id is legal in all three', () => {
    const values = [
      'https://www.youtube.com/embed/videoseries?list=PBS',
      'https://www.youtube.com/embed?listType=user_uploads&list=PBS',
      'https://www.youtube.com/embed/live_stream?channel=PBS',
    ]
    const expected = ['playlist/PBS', 'user/PBS', 'channel/PBS']
    const ids = values.map((value) => youtubeResolveEmbed(carrierUrl(value, hosts))?.id)

    expect(ids).toEqual(expected)
  })

  it('should return undefined for a videoseries embed with no list', () => {
    const value = 'https://www.youtube.com/embed/videoseries'

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should return undefined for a bare embed url naming no content', () => {
    const value = 'https://www.youtube.com/embed/?wmode=transparent'

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toBeUndefined()
  })

  // `listType=search` named a query, not an id, and YouTube removed it in 2020: deliberately
  // left for the generic handling, which keeps whatever the publisher wrote.
  it('should not claim a listType=search embed', () => {
    const value = 'https://www.youtube.com/embed?listType=search&list=timelapse'

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should use a malformed playlist id as written, even if the player answers an error', () => {
    const value =
      'https://www.youtube.com/embed/videoseries?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf%26index%3D2'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'playlist/PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf&index=2',
      src: 'https://www.youtube.com/embed/videoseries?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf%26index=2',
      url: 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf%26index=2',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should use a malformed channel id as written, even if the player answers an error', () => {
    const value =
      'https://www.youtube.com/embed/live_stream?channel=UCuAXFkgsw1L7xaCfnd5JJOw%26autoplay%3D1'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'channel/UCuAXFkgsw1L7xaCfnd5JJOw&autoplay=1',
      src: 'https://www.youtube.com/embed/live_stream?channel=UCuAXFkgsw1L7xaCfnd5JJOw%26autoplay=1',
      url: 'https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw&autoplay=1',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should keep a decoded uploads username carrying a separator in one path segment', () => {
    const value = 'https://www.youtube.com/embed?listType=user_uploads&list=SomeUser%2F..%2Fx'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'user/SomeUser/../x',
      src: 'https://www.youtube.com/embed?listType=user_uploads&list=SomeUser/../x',
      url: 'https://www.youtube.com/user/SomeUser%2F..%2Fx',
      ratio: '16/9',
    }

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
  })

  it('should return undefined for a user_uploads embed with no list', () => {
    const value = 'https://www.youtube.com/embed?listType=user_uploads'

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toBeUndefined()
  })

  it('should return undefined for a live_stream embed with no channel', () => {
    const value = 'https://www.youtube.com/embed/live_stream'

    expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toBeUndefined()
  })

  // The Flash player took its playlist on `/p/{id}`, the modern `list=PL{id}` without the prefix.
  // The swf is dead, so these render nothing today.
  describe('the Flash-era playlist player', () => {
    it('should resolve a /p/ playlist to the playlist embed, posterless', () => {
      const value = 'http://www.youtube.com/p/7BE4DDAC0A0D31AF?hl=es_ES&fs=1'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist/PL7BE4DDAC0A0D31AF',
        src: 'https://www.youtube.com/embed/videoseries?list=PL7BE4DDAC0A0D31AF',
        url: 'https://www.youtube.com/playlist?list=PL7BE4DDAC0A0D31AF',
        ratio: '16/9',
      }

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
    })

    it('should decode a /p/ playlist id before it moves into the query', () => {
      const value = 'http://www.youtube.com/p/7BE4DDAC0A0D%2F3?hl=en'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist/PL7BE4DDAC0A0D/3',
        src: 'https://www.youtube.com/embed/videoseries?list=PL7BE4DDAC0A0D/3',
        url: 'https://www.youtube.com/playlist?list=PL7BE4DDAC0A0D/3',
        ratio: '16/9',
      }

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
    })

    // Half the corpus specimens join the player options with `&` instead of `?`, so the id
    // arrives as the head of the path segment rather than as the whole of it.
    it('should resolve a /p/ playlist whose options ride on a stray ampersand', () => {
      const value = 'http://www.youtube.com/p/B863A0EC10FE8F5B&hl=en&fs=1'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist/PLB863A0EC10FE8F5B',
        src: 'https://www.youtube.com/embed/videoseries?list=PLB863A0EC10FE8F5B',
        url: 'https://www.youtube.com/playlist?list=PLB863A0EC10FE8F5B',
        ratio: '16/9',
      }

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
    })

    it('should use a malformed /p/ id as written, even if the player answers an error', () => {
      const value = 'http://www.youtube.com/p/somechannelname'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist/PLsomechannelname',
        src: 'https://www.youtube.com/embed/videoseries?list=PLsomechannelname',
        url: 'https://www.youtube.com/playlist?list=PLsomechannelname',
        ratio: '16/9',
      }

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
    })

    it('should refuse a bare /p/ path naming no playlist', () => {
      const value = 'http://www.youtube.com/p/'

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toBeUndefined()
    })
  })

  // The playlist page refuses framing, so an iframe of it renders nothing today.
  describe('the playlist page framed as a player', () => {
    it('should resolve the playlist page to the playlist embed, posterless', () => {
      const value = 'http://www.youtube.com/playlist?list=PLHAu2cs0K6-czSZed7KuwocNWcrXaE6xX'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist/PLHAu2cs0K6-czSZed7KuwocNWcrXaE6xX',
        src: 'https://www.youtube.com/embed/videoseries?list=PLHAu2cs0K6-czSZed7KuwocNWcrXaE6xX',
        url: 'https://www.youtube.com/playlist?list=PLHAu2cs0K6-czSZed7KuwocNWcrXaE6xX',
        ratio: '16/9',
      }

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
    })

    it('should drop the interface language the playlist page carries', () => {
      const value = 'http://www.youtube.com/playlist?list=PLCBA17066B8D68581&hl=nl_NL'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist/PLCBA17066B8D68581',
        src: 'https://www.youtube.com/embed/videoseries?list=PLCBA17066B8D68581',
        url: 'https://www.youtube.com/playlist?list=PLCBA17066B8D68581',
        ratio: '16/9',
      }

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toEqual(expected)
    })

    it('should refuse a bare playlist page naming no list', () => {
      const value = 'https://www.youtube.com/playlist'

      expect(youtubeResolveEmbed(carrierUrl(value, hosts))).toBeUndefined()
    })
  })
})

// The same poster, as YouTube serves it on each image host and route.
const thumbnailUrls: Array<string> = [
  'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  'https://i.ytimg.com/vi_webp/dQw4w9WgXcQ/maxresdefault.webp',
  'https://i.ytimg.com/an_webp/dQw4w9WgXcQ/mqdefault_6s.webp?du=3000',
  'https://i1.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  'https://i4.ytimg.com/vi/dQw4w9WgXcQ/0.jpg',
  'https://i9.ytimg.com/vi_webp/dQw4w9WgXcQ/mqdefault.webp',
  'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  'https://img.youtube.com/vi_webp/dQw4w9WgXcQ/hqdefault.webp',
  '//i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
]

describe('readThumbnailVideoId', () => {
  describe('happy paths', () => {
    it.each(thumbnailUrls)('should read the video id off %s', (value) => {
      expect(readThumbnailVideoId(matchUrl(value, baseContext))).toBe('dQw4w9WgXcQ')
    })

    it('should read the video id off a parsed url', () => {
      const value = new URL('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg')

      expect(readThumbnailVideoId(value)).toBe('dQw4w9WgXcQ')
    })
  })

  describe('sad paths', () => {
    it('should ignore the channel art route', () => {
      const value = 'https://i.ytimg.com/an/cv7KJIAsiddB2YRegvrF7g/featured_channel.jpg?v=5ad3b468'

      expect(readThumbnailVideoId(matchUrl(value, baseContext))).toBeUndefined()
    })

    it("should ignore Blogger's own poster route", () => {
      const value = 'https://i9.ytimg.com/vi_blogger/Gs4OK9-5zGb0/1.jpg'

      expect(readThumbnailVideoId(matchUrl(value, baseContext))).toBeUndefined()
    })

    it('should ignore a static asset', () => {
      const value = 'https://s.ytimg.com/yt/img/pixel-vfl3z5WfW.gif'

      expect(readThumbnailVideoId(matchUrl(value, baseContext))).toBeUndefined()
    })

    it('should ignore a foreign host carrying the same path', () => {
      const value = 'https://example.com/vi/dQw4w9WgXcQ/hqdefault.jpg'

      expect(readThumbnailVideoId(matchUrl(value, baseContext))).toBeUndefined()
    })

    it('should ignore a missing url', () => {
      expect(readThumbnailVideoId(undefined)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    it('should read the route in any case', () => {
      const value = 'https://i.ytimg.com/VI/dQw4w9WgXcQ/hqdefault.jpg'

      expect(readThumbnailVideoId(matchUrl(value, baseContext))).toBe('dQw4w9WgXcQ')
    })

    it('should read back the url composeThumbnailUrl writes', () => {
      const value = matchUrl(composeThumbnailUrl('dQw4w9WgXcQ'), baseContext)

      expect(readThumbnailVideoId(value)).toBe('dQw4w9WgXcQ')
    })
  })
})

describe('isVideoId', () => {
  describe('happy paths', () => {
    it('should accept an id of letters, digits, underscore and dash', () => {
      expect(isVideoId('dQw4w9WgXcQ')).toBe(true)
      expect(isVideoId('a_b-c1D2e3F')).toBe(true)
      expect(isVideoId('___________')).toBe(true)
    })
  })

  describe('sad paths', () => {
    it('should reject an id of the wrong length', () => {
      expect(isVideoId('dQw4w9WgXc')).toBe(false)
      expect(isVideoId('dQw4w9WgXcQQ')).toBe(false)
      expect(isVideoId('')).toBe(false)
    })

    it('should reject characters outside the id alphabet', () => {
      expect(isVideoId('dQw4w9WgXc.')).toBe(false)
      expect(isVideoId('dQw4w9WgX Q')).toBe(false)
      expect(isVideoId('dQw4w9WgXc/')).toBe(false)
    })

    it('should reject a path traversal that happens to be the right length', () => {
      expect(isVideoId('../../evil/')).toBe(false)
    })
  })

  describe('edge cases', () => {
    // Both are 11 valid id characters but name an embed path, so a video url built from
    // either would be bogus.
    it('should reject the playlist and live-stream path words', () => {
      expect(isVideoId('videoseries')).toBe(false)
      expect(isVideoId('live_stream')).toBe(false)
    })

    it('should reject an id padded with whitespace', () => {
      expect(isVideoId(' dQw4w9WgXcQ')).toBe(false)
      expect(isVideoId('dQw4w9WgXcQ\n')).toBe(false)
    })
  })
})

describe('composeEmbedUrl', () => {
  it('should build the player url from an id', () => {
    const value = 'dQw4w9WgXcQ'
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect(composeEmbedUrl(value)).toBe(expected)
  })

  it('should append params as a query string', () => {
    const value = 'dQw4w9WgXcQ'
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=42'

    expect(composeEmbedUrl(value, { start: '42' })).toBe(expected)
  })

  it('should join several params with an ampersand', () => {
    const value = 'videoseries'
    const expected = 'https://www.youtube.com/embed/videoseries?list=PL1&index=2'

    expect(composeEmbedUrl(value, { list: 'PL1', index: '2' })).toBe(expected)
  })

  it('should stay bare for an empty param object', () => {
    const value = 'dQw4w9WgXcQ'
    const expected = 'https://www.youtube.com/embed/dQw4w9WgXcQ'

    expect(composeEmbedUrl(value, {})).toBe(expected)
  })

  // One param whose value happens to contain the separator, not two params. Encoding is what
  // keeps it that way, so a feed cannot smuggle `autoplay` in through a list id.
  it('should encode a separator inside a value instead of starting a new param', () => {
    const value = 'videoseries'
    const expected = 'https://www.youtube.com/embed/videoseries?list=PL1%26autoplay=1'

    expect(composeEmbedUrl(value, { list: 'PL1&autoplay=1' })).toBe(expected)
  })
})

describe('composeThumbnailUrl', () => {
  it('should build hqdefault thumbnail url', () => {
    const value = 'dQw4w9WgXcQ'
    const expected = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'

    expect(composeThumbnailUrl(value)).toBe(expected)
  })
})

describeForEachParser('youtubeIframeEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, youtubeIframeEmbedResolver)

  it('should extract metadata from a youtube iframe', async () => {
    const value = '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should extract metadata from a youtube subdomain iframe', async () => {
    const value = '<iframe src="https://m.youtube.com/watch?v=dQw4w9WgXcQ"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should extract metadata from a youtu.be iframe', async () => {
    const value = '<iframe src="https://youtu.be/dQw4w9WgXcQ"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  // YouTube's own oEmbed html, which is what a WordPress oEmbed cache stores and republishes.
  it('should read the name the carrier states', async () => {
    const value = html`
      <iframe
        width="560"
        height="315"
        src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        title="Kraftwerk - Autobahn (1974)"
        frameborder="0"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
      title: 'Kraftwerk - Autobahn (1974)',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should drop the numbered label a page with two players writes', async () => {
    const value = html`
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" title="YouTube video player 2"></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should not take the player label the carrier states', async () => {
    const value = html`
      <iframe
        src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        title="YouTube video player"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should drop the label the AllVideos Joomla plugin writes', async () => {
    const value = html`
      <iframe
        src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        title="JoomlaWorks AllVideos Player"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should read the name the playlist carrier states', async () => {
    const value = html`
      <iframe
        src="https://www.youtube.com/embed/videoseries?list=PLabc123"
        title="Ambient works, 1992"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'playlist/PLabc123',
      src: 'https://www.youtube.com/embed/videoseries?list=PLabc123',
      url: 'https://www.youtube.com/playlist?list=PLabc123',
      ratio: '16/9',
      title: 'Ambient works, 1992',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should extract metadata from a youtube-nocookie iframe', async () => {
    const value = '<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>'
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should extract metadata from a Flash embed on the googleapis host', async () => {
    const value = html`
      <embed
        src="http://youtube.googleapis.com/v/dQw4w9WgXcQ&hl=en_US"
        type="application/x-shockwave-flash"
      />
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should return undefined for non-youtube iframes', async () => {
    const value = '<iframe src="https://example.com/video"></iframe>'

    expect(await extract(value)).toBeUndefined()
  })

  // Regression: a non-youtube host carrying a watch?v=<id> shaped query must
  // not be claimed just because extractVideoId could parse the id from it.
  it('should reject iframe with valid video id but wrong host', async () => {
    const value = '<iframe src="https://evil.com/watch?v=dQw4w9WgXcQ"></iframe>'

    expect(await extract(value)).toBeUndefined()
  })

  it('should return undefined for an iframe with an empty src', async () => {
    const value = '<iframe src=""></iframe>'

    expect(await extract(value)).toBeUndefined()
  })

  it('should ignore the subscribe button that names its channel by id', async () => {
    const value =
      '<iframe src="https://www.youtube.com/subscribe_embed?usegapi=1&channelid=UCDP6UUSHAn--bITwyf6uycQ&layout=full"></iframe>'

    expect(await extract(value)).toBeUndefined()
  })

  it('should ignore the subscribe button that names its channel by user', async () => {
    const value = '<iframe src="http://www.youtube.com/subscribe_widget?p=tyndago"></iframe>'

    expect(await extract(value)).toBeUndefined()
  })

  // The Flash playlist arrives on an `<embed>`, never an iframe: the form predates the iframe
  // player, so the carrier is the half of this that has to keep working.
  it('should extract the playlist from a Flash embed carrier', async () => {
    const value = html`
      <embed
        src="http://www.youtube.com/p/7BE4DDAC0A0D31AF?hl=es_ES&fs=1"
        type="application/x-shockwave-flash"
      />
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'playlist/PL7BE4DDAC0A0D31AF',
      src: 'https://www.youtube.com/embed/videoseries?list=PL7BE4DDAC0A0D31AF',
      url: 'https://www.youtube.com/playlist?list=PL7BE4DDAC0A0D31AF',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should extract the playlist from an iframe of the playlist page', async () => {
    const value = html`
      <iframe
        loading="lazy"
        width="720"
        height="100"
        src="https://www.youtube.com/playlist?list=OLAK5uy_kBWIsyax4PGdXtYCjyBiwwiztBrMzKqq8"
        allow="encrypted-media"
        frameborder="0"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'youtube',
      id: 'playlist/OLAK5uy_kBWIsyax4PGdXtYCjyBiwwiztBrMzKqq8',
      src: 'https://www.youtube.com/embed/videoseries?list=OLAK5uy_kBWIsyax4PGdXtYCjyBiwwiztBrMzKqq8',
      url: 'https://www.youtube.com/playlist?list=OLAK5uy_kBWIsyax4PGdXtYCjyBiwwiztBrMzKqq8',
      ratio: '16/9',
    }

    expect(await extract(value)).toEqual(expected)
  })
})

describeForEachParser('youtubeFrontendEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, youtubeFrontendEmbedResolver)

  describe('happy paths', () => {
    it('should rebuild an Invidious share snippet onto the YouTube player', async () => {
      const value = html`
        <iframe
          id="ivplayer"
          width="640"
          height="360"
          src="https://invidious.kavin.rocks/embed/zz5KauCbjPI"
          style="border:none;"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'zz5KauCbjPI',
        src: 'https://www.youtube.com/embed/zz5KauCbjPI',
        url: 'https://www.youtube.com/watch?v=zz5KauCbjPI',
        thumbnail: 'https://i.ytimg.com/vi/zz5KauCbjPI/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild a Piped frame by its host name alone', async () => {
      const value = html`
        <iframe
          src="https://piped.adminforge.de/embed/-oschd3Jshk"
          width="686"
          height="384"
          allow="autoplay"
          allowfullscreen=""
          frameborder="0"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: '-oschd3Jshk',
        src: 'https://www.youtube.com/embed/-oschd3Jshk',
        url: 'https://www.youtube.com/watch?v=-oschd3Jshk',
        thumbnail: 'https://i.ytimg.com/vi/-oschd3Jshk/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild an Invidious frame by its host name alone', async () => {
      const value = html`
        <iframe
          src="https://invidious.fdn.fr/embed/uC7h7pku900"
          width="560"
          height="315"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'uC7h7pku900',
        src: 'https://www.youtube.com/embed/uC7h7pku900',
        url: 'https://www.youtube.com/watch?v=uC7h7pku900',
        thumbnail: 'https://i.ytimg.com/vi/uC7h7pku900/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild an Invidious share snippet on a host without the name', async () => {
      const value = html`
        <iframe
          id="ivplayer"
          src="https://www.invidio.us/embed/i1IKnWDecwA"
          type="text/html"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'i1IKnWDecwA',
        src: 'https://www.youtube.com/embed/i1IKnWDecwA',
        url: 'https://www.youtube.com/watch?v=i1IKnWDecwA',
        thumbnail: 'https://i.ytimg.com/vi/i1IKnWDecwA/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild a frame on a named Invidious host', async () => {
      const value = html`
        <iframe
          width="560"
          height="315"
          src="https://yewtu.be/embed/OINa46HeWg8"
          frameborder="0"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'OINa46HeWg8',
        src: 'https://www.youtube.com/embed/OINa46HeWg8',
        url: 'https://www.youtube.com/watch?v=OINa46HeWg8',
        thumbnail: 'https://i.ytimg.com/vi/OINa46HeWg8/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild a frame on a subdomain of a named Invidious host', async () => {
      const value = html`
        <iframe
          src="https://www.yewtu.be/embed/3YzRyjDLov8?autoplay=0&rel=0"
          style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border:0;"
          allowfullscreen
          title="Route 666 by Helltrain"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: '3YzRyjDLov8',
        src: 'https://www.youtube.com/embed/3YzRyjDLov8',
        url: 'https://www.youtube.com/watch?v=3YzRyjDLov8',
        thumbnail: 'https://i.ytimg.com/vi/3YzRyjDLov8/hqdefault.jpg',
        ratio: '16/9',
        title: 'Route 666 by Helltrain',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild a frame on the original Invidious host', async () => {
      const value = html`
        <iframe
          width="560"
          height="315"
          src="https://www.invidio.us/embed/rYg40pJDF_A"
          frameborder="0"
          allow="encrypted-media;"
          allowfullscreen
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'rYg40pJDF_A',
        src: 'https://www.youtube.com/embed/rYg40pJDF_A',
        url: 'https://www.youtube.com/watch?v=rYg40pJDF_A',
        thumbnail: 'https://i.ytimg.com/vi/rYg40pJDF_A/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild a frame on the nadeko Invidious host', async () => {
      const value = html`
        <iframe
          width="640"
          height="360"
          src="https://inv.nadeko.net/embed/jTL_7Dhv6ww"
          frameborder="0"
          allowfullscreen
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'jTL_7Dhv6ww',
        src: 'https://www.youtube.com/embed/jTL_7Dhv6ww',
        url: 'https://www.youtube.com/watch?v=jTL_7Dhv6ww',
        thumbnail: 'https://i.ytimg.com/vi/jTL_7Dhv6ww/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild a frame on the riverside Invidious host', async () => {
      const value = html`
        <iframe
          class="responsive-iframe"
          src="https://inv.riverside.rocks/embed/PwV1-wZzT1Y"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'PwV1-wZzT1Y',
        src: 'https://www.youtube.com/embed/PwV1-wZzT1Y',
        url: 'https://www.youtube.com/watch?v=PwV1-wZzT1Y',
        thumbnail: 'https://i.ytimg.com/vi/PwV1-wZzT1Y/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should rebuild a playlist frame onto the YouTube playlist player', async () => {
      const value = html`
        <iframe
          loading="lazy"
          width="360"
          height="180"
          src="https://inv.nadeko.net/embed/videoseries?list=OLAK5uy_nVrjWQJmbCwPk4l9KSh3t-zh46M7hs9tU"
          frameborder="0"
          allowfullscreen=""
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist/OLAK5uy_nVrjWQJmbCwPk4l9KSh3t-zh46M7hs9tU',
        src: 'https://www.youtube.com/embed/videoseries?list=OLAK5uy_nVrjWQJmbCwPk4l9KSh3t-zh46M7hs9tU',
        url: 'https://www.youtube.com/playlist?list=OLAK5uy_nVrjWQJmbCwPk4l9KSh3t-zh46M7hs9tU',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the start an Invidious frame states', async () => {
      const value = html`
        <iframe
          id="ivplayer"
          class="video"
          style="border: none;"
          src="https://invidious.snopyta.org/embed/CjOT3CFy15Y?start=1009"
          width="640"
          height="360"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'CjOT3CFy15Y',
        src: 'https://www.youtube.com/embed/CjOT3CFy15Y?start=1009',
        url: 'https://www.youtube.com/watch?v=CjOT3CFy15Y',
        thumbnail: 'https://i.ytimg.com/vi/CjOT3CFy15Y/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should move the share snippet offset over as the start', async () => {
      const value = html`
        <iframe
          id='ivplayer'
          width='640'
          height='360'
          src='https://yewtu.be/embed/4hDbhjgsAHg?t=7'
          style='border:none;'
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: '4hDbhjgsAHg',
        src: 'https://www.youtube.com/embed/4hDbhjgsAHg?start=7',
        url: 'https://www.youtube.com/watch?v=4hDbhjgsAHg',
        thumbnail: 'https://i.ytimg.com/vi/4hDbhjgsAHg/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should move an Invidious continue offset over as the start', async () => {
      const value = html`
        <iframe
          loading="lazy"
          id="ivplayer"
          type="text/html"
          src="https://invidious.silkky.cloud/embed/hZaQfnW1djo?time_continue=2&hl=en-US&local=true&autoplay=0&subtitles=%2C%2C"
          width="700"
          height="390"
          frameborder="0"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'hZaQfnW1djo',
        src: 'https://www.youtube.com/embed/hZaQfnW1djo?start=2',
        url: 'https://www.youtube.com/watch?v=hZaQfnW1djo',
        thumbnail: 'https://i.ytimg.com/vi/hZaQfnW1djo/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore an embed path on a host without the name or the snippet id', async () => {
      const value = '<iframe src="https://evil.test/embed/zz5KauCbjPI"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore an instance host outside the named ones', async () => {
      const value = html`
        <iframe
          src="https://iv.melmac.space/embed/fHKJ6IXcJ0I"
          width="686"
          height="384"
          allow="autoplay"
          allowfullscreen=""
          frameborder="0"
        ></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a host whose first label only starts with the name', async () => {
      const value = '<iframe src="https://pipedrive.example.com/embed/zz5KauCbjPI"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore an instance host whose path opens on another route', async () => {
      const value = '<iframe src="https://invidious.example.com/videos/embed/zz5KauCbjPI"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a path opening on a backslash and a host', async () => {
      const value =
        '<iframe src="https://invidious.example.com/\\example.com/embed/zz5KauCbjPI"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a path opening on a backslash and a malformed host', async () => {
      const value = '<iframe src="https://invidious.example.com/\\[x/embed/zz5KauCbjPI"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    it('should keep an escaped ampersand inside a kept value', async () => {
      const value = html`
        <iframe
          id="ivplayer"
          src="https://invidious.example.com/embed/CjOT3CFy15Y?list=PLa%26b"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'CjOT3CFy15Y',
        src: 'https://www.youtube.com/embed/CjOT3CFy15Y?list=PLa%26b',
        url: 'https://www.youtube.com/watch?v=CjOT3CFy15Y',
        thumbnail: 'https://i.ytimg.com/vi/CjOT3CFy15Y/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should take the offset before the start, as the front ends read them', async () => {
      const value = html`
        <iframe
          id="ivplayer"
          src="https://invidious.example.com/embed/CjOT3CFy15Y?t=1m30s&start=1009"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'CjOT3CFy15Y',
        src: 'https://www.youtube.com/embed/CjOT3CFy15Y?start=90',
        url: 'https://www.youtube.com/watch?v=CjOT3CFy15Y',
        thumbnail: 'https://i.ytimg.com/vi/CjOT3CFy15Y/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describeForEachParser('youtubeAmpEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, youtubeAmpEmbedResolver)

  describe('happy paths', () => {
    it('should extract metadata from the videoid alone', async () => {
      const value = '<amp-youtube data-videoid="dQw4w9WgXcQ"></amp-youtube>'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the player ratio over the size the element declares', async () => {
      const value = html`
        <amp-youtube
          data-videoid="dQw4w9WgXcQ"
          width="480"
          height="270"
          layout="responsive"
        ></amp-youtube>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should carry the playback window from data-param attributes', async () => {
      const value = html`
        <amp-youtube data-videoid="dQw4w9WgXcQ" data-param-start="30" data-param-end="90">
        </amp-youtube>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=30&end=90',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should carry the playlist and its position from data-param attributes', async () => {
      const value = html`
        <amp-youtube
          data-videoid="dQw4w9WgXcQ"
          data-param-list="PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf"
          data-param-index="2"
        >
        </amp-youtube>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf&index=2',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The same set the url form keeps, so an AMP embed and an ordinary one resolve alike:
    // autoplay, rel and the rest change nothing a reader can see from a placeholder.
    it('should drop data-param attributes outside the carried set', async () => {
      const value = html`
        <amp-youtube data-videoid="dQw4w9WgXcQ" data-param-autoplay="1" data-param-rel="0">
        </amp-youtube>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should return undefined for an element with no videoid', async () => {
      const value = '<amp-youtube width="480" height="270"></amp-youtube>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should return undefined for an empty videoid', async () => {
      const value = '<amp-youtube data-videoid=""></amp-youtube>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should return undefined for a videoid holding a route word', async () => {
      const value = '<amp-youtube data-videoid="videoseries"></amp-youtube>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should keep a videoid holding slashes inside one path segment', async () => {
      const value = '<amp-youtube data-videoid="../../evil"></amp-youtube>'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: '../../evil',
        src: 'https://www.youtube.com/embed/..%2F..%2Fevil',
        url: 'https://www.youtube.com/watch?v=../../evil',
        thumbnail: 'https://i.ytimg.com/vi/..%2F..%2Fevil/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep a live channel id holding slashes inside one path segment', async () => {
      const value = '<amp-youtube data-live-channelid="../../evil"></amp-youtube>'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'channel/../../evil',
        src: 'https://www.youtube.com/embed/live_stream?channel=../../evil',
        url: 'https://www.youtube.com/channel/..%2F..%2Fevil',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the channel-live variant', () => {
    it('should resolve data-live-channelid to the channel live embed, posterless', async () => {
      const value = '<amp-youtube data-live-channelid="UCuAXFkgsw1L7xaCfnd5JJOw"></amp-youtube>'
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'channel/UCuAXFkgsw1L7xaCfnd5JJOw',
        src: 'https://www.youtube.com/embed/live_stream?channel=UCuAXFkgsw1L7xaCfnd5JJOw',
        url: 'https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should prefer the video over the channel when the element states both', async () => {
      const value = html`
        <amp-youtube
          data-videoid="dQw4w9WgXcQ"
          data-live-channelid="UCuAXFkgsw1L7xaCfnd5JJOw"
        ></amp-youtube>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describeForEachParser('youtubeFc2EmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, youtubeFc2EmbedResolver)

  describe('happy paths', () => {
    it('should read the video and its title out of the shell query', async () => {
      const value = html`
        <iframe
          width="560"
          height="315"
          src="https://static.fc2.com/misc/blog/view/ext_youtube_player.html?autoplay=1&id=WpKmsv98HlI&width=560&height=315&title=Fun%20day%20for%20Longers"
          frameborder="0"
          allowfullscreen=""
          allow="autoplay; encrypted-media"
          data-id="WpKmsv98HlI"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'WpKmsv98HlI',
        src: 'https://www.youtube.com/embed/WpKmsv98HlI',
        url: 'https://www.youtube.com/watch?v=WpKmsv98HlI',
        thumbnail: 'https://i.ytimg.com/vi/WpKmsv98HlI/hqdefault.jpg',
        ratio: '16/9',
        title: 'Fun day for Longers',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should use a malformed query id as written, even if the player answers an error', async () => {
      const value = html`
        <iframe
          src="https://static.fc2.com/misc/blog/view/ext_youtube_player.html?id=playlist"
          data-id="NBwJR7X3krE"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'playlist',
        src: 'https://www.youtube.com/embed/playlist',
        url: 'https://www.youtube.com/watch?v=playlist',
        thumbnail: 'https://i.ytimg.com/vi/playlist/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should prefer the query id over a differing id attribute', async () => {
      const value = html`
        <iframe
          src="https://static.fc2.com/misc/blog/view/ext_youtube_player.html?id=NBwJR7X3krE"
          data-id="xXRA58sQuZE"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'NBwJR7X3krE',
        src: 'https://www.youtube.com/embed/NBwJR7X3krE',
        url: 'https://www.youtube.com/watch?v=NBwJR7X3krE',
        thumbnail: 'https://i.ytimg.com/vi/NBwJR7X3krE/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore the shell path on a foreign host', async () => {
      const value = html`
        <iframe src="https://evil.test/misc/blog/view/ext_youtube_player.html?id=dQw4w9WgXcQ"></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore the shell path on another FC2 host', async () => {
      const value = html`
        <iframe src="https://blog.fc2.com/misc/blog/view/ext_youtube_player.html?id=dQw4w9WgXcQ"></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore another page on the asset host', async () => {
      const value = html`
        <iframe src="https://static.fc2.com/misc/blog/view/other.html?id=dQw4w9WgXcQ"></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a path going on past the shell', async () => {
      const value = html`
        <iframe src="https://static.fc2.com/misc/blog/view/ext_youtube_player.html/x?id=dQw4w9WgXcQ"></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    it('should leave the title unset when the query title is empty', async () => {
      const value = html`
        <iframe src="https://static.fc2.com/misc/blog/view/ext_youtube_player.html?id=dQw4w9WgXcQ&title="></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should leave the title unset when the query title is the string undefined', async () => {
      const value = html`
        <iframe src="https://static.fc2.com/misc/blog/view/ext_youtube_player.html?id=dQw4w9WgXcQ&title=undefined"></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'dQw4w9WgXcQ',
        src: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describeForEachParser('youtubeMetasliderEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, youtubeMetasliderEmbedResolver)

  describe('happy paths', () => {
    it('should resolve the MetaSlider Pro slide with its start offset', async () => {
      const value = html`
        <li
          class="slide-26693 ms-youtube "
          style="display: none; width: 100%;"
          data-slide-type="youtube"
          data-date="2026-09-21 16:38:29"
          data-filename="youtube_aQD0yfzOJsU.webp"
        >
          <div
            style="position:relative;padding-bottom:178.08988764045%;height:0"
            class="youtube"
            data-id="aQD0yfzOJsU"
            data-start="0"
            data-auto-play="0"
            data-mute="1"
            data-show-controls="0"
            data-show-related="0"
            data-theme="dark"
            data-color="red"
            data-lazy-load="0"
          ></div>
        </li>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'aQD0yfzOJsU',
        src: 'https://www.youtube.com/embed/aQD0yfzOJsU?start=0',
        url: 'https://www.youtube.com/watch?v=aQD0yfzOJsU',
        thumbnail: 'https://i.ytimg.com/vi/aQD0yfzOJsU/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the title off the lazy slide poster', async () => {
      const value = html`
        <li class="slide-21004 ms-youtube ">
          <div
            style="position:relative;padding-bottom:56.3%;height:0"
            class="youtube"
            data-id="i1kWnkHjDMI"
            data-start="0"
            data-lazy-load="1"
          >
            <img
              loading="lazy"
              decoding="async"
              src="https://example.com/wp-content/uploads/2025/06/youtube_i1kWnkHjDMI-640x360.jpg"
              alt="Dr. Javier Gómez | Especialista en Cirugía Oral y Maxilofacial"
              class="msDefaultImage"
              height="563"
              width="1000"
            />
            <span class="play_button">
              <a tabindex="0" role="button" id="toggle">
                <img
                  width="75"
                  src="https://example.com/wp-content/plugins/ml-slider-pro/modules/youtube/assets/yt-play-red.png"
                >
              </a>
            </span>
          </div>
        </li>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'i1kWnkHjDMI',
        src: 'https://www.youtube.com/embed/i1kWnkHjDMI?start=0',
        url: 'https://www.youtube.com/watch?v=i1kWnkHjDMI',
        thumbnail: 'https://i.ytimg.com/vi/i1kWnkHjDMI/hqdefault.jpg',
        ratio: '16/9',
        title: 'Dr. Javier Gómez | Especialista en Cirugía Oral y Maxilofacial',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should resolve a slide with no start offset', async () => {
      const value = html`
        <li class="slide-1307417 ms-youtube ">
          <div
            class="youtube"
            data-id="i0i36AlJciI"
          ></div>
        </li>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'i0i36AlJciI',
        src: 'https://www.youtube.com/embed/i0i36AlJciI',
        url: 'https://www.youtube.com/watch?v=i0i36AlJciI',
        thumbnail: 'https://i.ytimg.com/vi/i0i36AlJciI/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a div.youtube outside a MetaSlider YouTube slide', async () => {
      const value = html`
        <li class="slide-26693 ms-image">
          <div
            class="youtube"
            data-id="aQD0yfzOJsU"
          ></div>
        </li>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a slide with an empty video id', async () => {
      const value = html`
        <li class="ms-youtube">
          <div
            class="youtube"
            data-id=""
          ></div>
        </li>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    it('should not read the play button alt as the title', async () => {
      const value = html`
        <li class="ms-youtube">
          <div
            class="youtube"
            data-id="i1kWnkHjDMI"
            data-lazy-load="1"
          >
            <span class="play_button">
              <img
                width="75"
                src="https://example.com/wp-content/plugins/ml-slider-pro/modules/youtube/assets/yt-play-red.png"
                alt="Play"
              >
            </span>
          </div>
        </li>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'i1kWnkHjDMI',
        src: 'https://www.youtube.com/embed/i1kWnkHjDMI',
        url: 'https://www.youtube.com/watch?v=i1kWnkHjDMI',
        thumbnail: 'https://i.ytimg.com/vi/i1kWnkHjDMI/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describeForEachParser('youtubeLiteEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, youtubeLiteEmbedResolver)

  describe('happy paths', () => {
    it('should read the id off the poster of the react-lite-youtube-embed facade', async () => {
      const value = html`
        <article
          class="yt-lite"
          data-title="What Independence Day Means for Israel"
          style="background-image:url(https://i.ytimg.com/vi/RrCe5eQOtdc/hqdefault.jpg);--aspect-ratio:56.25%"
        >
          <button
            type="button"
            class="lty-playbtn"
            aria-label="Watch What Independence Day Means for Israel"
          ></button>
        </article>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'RrCe5eQOtdc',
        src: 'https://www.youtube.com/embed/RrCe5eQOtdc',
        url: 'https://www.youtube.com/watch?v=RrCe5eQOtdc',
        thumbnail: 'https://i.ytimg.com/vi/RrCe5eQOtdc/hqdefault.jpg',
        ratio: '16/9',
        title: 'What Independence Day Means for Israel',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the id off a poster on img.youtube.com', async () => {
      const value = html`
        <article
          class="yt-lite"
          data-title="WebdriverIO Tutorials: Snapshot Testing"
          style="background-image:url(https://img.youtube.com/vi/wQRGpWX3fsk/hqdefault.jpg);--aspect-ratio:56.25%"
        >
          <button
            type="button"
            class="lty-playbtn"
          ></button>
        </article>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'wQRGpWX3fsk',
        src: 'https://www.youtube.com/embed/wQRGpWX3fsk',
        url: 'https://www.youtube.com/watch?v=wQRGpWX3fsk',
        thumbnail: 'https://i.ytimg.com/vi/wQRGpWX3fsk/hqdefault.jpg',
        ratio: '16/9',
        title: 'WebdriverIO Tutorials: Snapshot Testing',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the id off the WebP poster of an untitled facade', async () => {
      const value = html`
        <article
          class="yt-lite"
          style="background-image:url(https://i.ytimg.com/vi_webp/auUwAuJ8P-I/maxresdefault.webp);--aspect-ratio:56.25%"
        >
          <button
            type="button"
            class="lty-playbtn"
            aria-label="Watch undefined"
          ></button>
        </article>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'auUwAuJ8P-I',
        src: 'https://www.youtube.com/embed/auUwAuJ8P-I',
        url: 'https://www.youtube.com/watch?v=auUwAuJ8P-I',
        thumbnail: 'https://i.ytimg.com/vi/auUwAuJ8P-I/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the id a publisher copy of the facade names in data-video-id', async () => {
      const value = html`
        <div
          class="yt-lite"
          data-video-id="j8foCnJQ_xI"
        >
          <button
            class="yt-lite__button"
            aria-label="Play video"
          >
            <img
              class="yt-lite__poster"
              src="https://example.org/blogs.insead.edu/dist/3/152/files/2026/02/limitless2026-thumbnail.jpg"
              alt="Watch the video"
            >
          </button>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'j8foCnJQ_xI',
        src: 'https://www.youtube.com/embed/j8foCnJQ_xI',
        url: 'https://www.youtube.com/watch?v=j8foCnJQ_xI',
        thumbnail:
          'https://example.org/blogs.insead.edu/dist/3/152/files/2026/02/limitless2026-thumbnail.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the id a publisher copy of the facade names in data-id', async () => {
      const value = html`
        <div
          class="yt-lite"
          data-id="v9LpTxMYaFI"
          style="position: relative; padding-bottom: 56.25%; height: 0;"
        >
          <img
            src="https://example.com/s/files/1/0810/2261/5854/files/EK5A2268.jpg?v=1777145029"
            alt="Play video"
          >
          <button aria-label="Play"></button>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'v9LpTxMYaFI',
        src: 'https://www.youtube.com/embed/v9LpTxMYaFI',
        url: 'https://www.youtube.com/watch?v=v9LpTxMYaFI',
        thumbnail: 'https://example.com/s/files/1/0810/2261/5854/files/EK5A2268.jpg?v=1777145029',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a poster on a foreign host carrying the same path', async () => {
      const value = html`
        <article
          class="yt-lite"
          style="background-image:url(https://evil.test/vi/RrCe5eQOtdc/hqdefault.jpg)"
        ></article>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a poster whose path opens with another route', async () => {
      const value = html`
        <article
          class="yt-lite"
          style="background-image:url(https://i.ytimg.com/cache/vi/RrCe5eQOtdc/hqdefault.jpg)"
        ></article>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a playlist facade, whose poster names only its cover video', async () => {
      const value = html`
        <article
          class="yt-lite"
          data-title="A playlist"
          style="background-image:url(https://i.ytimg.com/vi/RrCe5eQOtdc/hqdefault.jpg)"
        >
          <div
            class="lty-playlist-icon"
            aria-hidden="true"
          ></div>
          <button
            type="button"
            class="lty-playbtn"
          ></button>
        </article>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should leave a facade that already holds its player to the iframe', async () => {
      const value = html`
        <article
          class="yt-lite lyt-activated"
          style="background-image:url(https://i.ytimg.com/vi/RrCe5eQOtdc/hqdefault.jpg)"
        >
          <iframe src="https://www.youtube-nocookie.com/embed/RrCe5eQOtdc?autoplay=1&start=30"></iframe>
        </article>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    it('should prefer the id a data attribute names over the poster', async () => {
      const value = html`
        <div
          class="yt-lite"
          data-id="v9LpTxMYaFI"
          style="background-image:url(https://i.ytimg.com/vi/RrCe5eQOtdc/hqdefault.jpg)"
        ></div>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'v9LpTxMYaFI',
        src: 'https://www.youtube.com/embed/v9LpTxMYaFI',
        url: 'https://www.youtube.com/watch?v=v9LpTxMYaFI',
        thumbnail: 'https://i.ytimg.com/vi/v9LpTxMYaFI/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should prefer data-video-id over data-id', async () => {
      const value = html`
        <div
          class="yt-lite"
          data-video-id="j8foCnJQ_xI"
          data-id="v9LpTxMYaFI"
        ></div>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'j8foCnJQ_xI',
        src: 'https://www.youtube.com/embed/j8foCnJQ_xI',
        url: 'https://www.youtube.com/watch?v=j8foCnJQ_xI',
        thumbnail: 'https://i.ytimg.com/vi/j8foCnJQ_xI/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it("should fall back to the YouTube poster when the facade's img has no src", async () => {
      const value = html`
        <div
          class="yt-lite"
          data-id="5fZCwhrJhCc"
        >
          <img
            loading="lazy"
            alt="Video thumbnail"
          >
          <button
            type="button"
            aria-label="Play video"
          ></button>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: '5fZCwhrJhCc',
        src: 'https://www.youtube.com/embed/5fZCwhrJhCc',
        url: 'https://www.youtube.com/watch?v=5fZCwhrJhCc',
        thumbnail: 'https://i.ytimg.com/vi/5fZCwhrJhCc/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should pass an id of unusual length as written', async () => {
      const value = html`
        <article
          class="yt-lite"
          style="background-image:url(https://i.ytimg.com/vi/RrCe5eQ/hqdefault.jpg)"
        ></article>
      `
      const expected: EmbedResolverResult = {
        provider: 'youtube',
        id: 'RrCe5eQ',
        src: 'https://www.youtube.com/embed/RrCe5eQ',
        url: 'https://www.youtube.com/watch?v=RrCe5eQ',
        thumbnail: 'https://i.ytimg.com/vi/RrCe5eQ/hqdefault.jpg',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})
