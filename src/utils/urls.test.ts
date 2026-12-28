import { describe, expect, it } from 'bun:test'
import { isHostOf } from 'trousse'
import type { TransformContext } from '../types.js'
import { baseContext } from './tests.js'
import {
  cleanLoadedUrl,
  cleanUrl,
  completeNestedHost,
  escapeNestedQuery,
  getUrlHooks,
  isMediaWikiFilePage,
  parseHostedUrl,
  parseMediaWikiFileName,
  parseUrlOnHosts,
  parseWrittenUrl,
  repairCarrierUrl,
  repairUrl,
  resolveOrKeepUrl,
} from './urls.js'

const { matchUrl } = getUrlHooks()

describe('parseUrlOnHosts', () => {
  const hosts = ['platform.example', 'other.example']

  it('should return the parsed url when it is on one of the hosts', () => {
    const value = 'https://platform.example/watch/123?v=1'
    const pathname = parseUrlOnHosts(matchUrl(value), hosts)?.pathname

    expect(pathname).toBe('/watch/123')
  })

  it('should accept a subdomain of a host', () => {
    const value = 'https://open.platform.example/track/123'
    const hostname = parseUrlOnHosts(matchUrl(value), hosts)?.hostname

    expect(hostname).toBe('open.platform.example')
  })

  it('should accept a listed host with an exact host check', () => {
    const value = 'https://platform.example/watch/123'
    const hostname = parseUrlOnHosts(matchUrl(value), hosts, isHostOf)?.hostname

    expect(hostname).toBe('platform.example')
  })

  it('should return undefined for a subdomain with an exact host check', () => {
    const value = 'https://cdn.platform.example/watch/123'

    expect(parseUrlOnHosts(matchUrl(value), hosts, isHostOf)).toBeUndefined()
  })

  it('should read a scheme followed by one slash as the host, not a path on the base', () => {
    const value = 'https:/platform.example/watch/123'
    const hostname = parseUrlOnHosts(matchUrl(value), hosts)?.hostname

    expect(hostname).toBe('platform.example')
  })

  it('should accept a protocol-relative url on a host', () => {
    const value = '//platform.example/watch/123'
    const hostname = parseUrlOnHosts(matchUrl(value), hosts)?.hostname

    expect(hostname).toBe('platform.example')
  })

  it('should trim whitespace around a query value', () => {
    const value = 'https://platform.example/watch?v=123 &t=10'
    const videoId = parseUrlOnHosts(matchUrl(value), hosts)?.searchParams.get('v')

    expect(videoId).toBe('123')
  })

  it('should trim whitespace around a path segment', () => {
    const value = 'https://platform.example/watch/123%20'
    const pathname = parseUrlOnHosts(matchUrl(value), hosts)?.pathname

    expect(pathname).toBe('/watch/123')
  })

  it('should repair a query glued onto the path after the host check', () => {
    const value = 'https://platform.example/v/123&t=6s'
    const parsed = parseUrlOnHosts(matchUrl(value), hosts)

    expect(parsed?.pathname).toBe('/v/123')
    expect(parsed?.searchParams.get('t')).toBe('6s')
  })

  it('should collapse a run of slashes in the path', () => {
    const value = 'https://platform.example//watch//123'
    const pathname = parseUrlOnHosts(matchUrl(value), hosts)?.pathname

    expect(pathname).toBe('/watch/123')
  })

  it('should hand a parsed url back once its host is checked', () => {
    const value = new URL('https://platform.example/v/123&t=6s')

    expect(parseUrlOnHosts(value, hosts)).toBe(value)
    expect(parseUrlOnHosts(new URL('https://elsewhere.example/v/1'), hosts)).toBeUndefined()
  })

  it('should fold a twice-escaped ampersand before the next parameter', () => {
    const value = 'https://platform.example/watch?v=123&amp;amp;key=abc'
    const key = parseUrlOnHosts(matchUrl(value), hosts)?.searchParams.get('key')

    expect(key).toBe('abc')
  })

  it('should fold an ampersand WordPress wrote as a percent-encoded entity', () => {
    const value = 'https://platform.example/watch?v=123&%23038;key=abc'
    const key = parseUrlOnHosts(matchUrl(value), hosts)?.searchParams.get('key')

    expect(key).toBe('abc')
  })

  it('should fold a percent-encoded WordPress ampersand a twice-escaped feed wrote', () => {
    const value = 'https://platform.example/watch?v=123&amp;%23038;key=abc'
    const key = parseUrlOnHosts(matchUrl(value), hosts)?.searchParams.get('key')

    expect(key).toBe('abc')
  })

  it('should return undefined for a url on another host', () => {
    const value = matchUrl('https://elsewhere.example/watch/123')

    expect(parseUrlOnHosts(value, hosts)).toBeUndefined()
  })

  it('should return undefined for a host that only ends with the name', () => {
    const value = matchUrl('https://notplatform.example/watch/123')

    expect(parseUrlOnHosts(value, hosts)).toBeUndefined()
  })

  it('should return undefined for a relative path', () => {
    const value = matchUrl('/watch/123')

    expect(parseUrlOnHosts(value, hosts)).toBeUndefined()
  })

  it('should return undefined for an unparseable url', () => {
    const value = matchUrl('http://[')

    expect(parseUrlOnHosts(value, hosts)).toBeUndefined()
  })

  it('should return undefined for an empty or undefined url', () => {
    const value = matchUrl('')

    expect(parseUrlOnHosts(value, hosts)).toBeUndefined()
    expect(parseUrlOnHosts(undefined, hosts)).toBeUndefined()
  })
})

describe('parseHostedUrl', () => {
  it('should read a query glued onto the path', () => {
    const value = matchUrl('https://video.example.org/embed/1&autoplay=1')
    const parsed = parseHostedUrl(value)

    expect(parsed?.search).toBe('?autoplay=1')
  })

  it('should return undefined for a url naming no host', () => {
    const value = matchUrl('/videos/embed/1')

    expect(parseHostedUrl(value)).toBeUndefined()
  })
})

describe('parseWrittenUrl', () => {
  it('should read a url whose scheme lost its colon', () => {
    const value = 'https//example.com/photo.jpg?w=300'
    const parsed = parseWrittenUrl(value)
    const expected = 'https://example.com/photo.jpg?w=300'

    expect(parsed?.href).toBe(expected)
  })

  it('should read the path of a relative url', () => {
    const value = '/images/photo.jpg'
    const parsed = parseWrittenUrl(value)

    expect(parsed?.pathname).toBe(value)
  })
})

describe('completeNestedHost', () => {
  const hostUrls: Array<string> = [
    'example.com',
    'example.com?id=1',
    'example.com/episode.mp3',
    'www.example.com/embed/1',
    'media.example.com:8080/episode.mp3',
  ]

  const otherValues: Array<string> = [
    'episode.mp3',
    'episode.mp3?id=1',
    'audio/episode.mp3',
    './episode.mp3',
    '/videos/12/',
    '//example.com/episode.mp3',
    'my episode.mp3',
    'config.xml',
    'index.php/episode',
    'v1.2/episode.mp3',
    'example:track:1',
    'https://example.com/episode.mp3',
    'https%3A%2F%2Fexample.com%2Fepisode.mp3',
    '',
  ]

  it.each(hostUrls)('should read %s as an https url', (value) => {
    const expected = `https://${value}`

    expect(completeNestedHost(value)).toBe(expected)
  })

  it.each(otherValues)('should keep %s as written', (value) => {
    expect(completeNestedHost(value)).toBe(value)
  })
})

describe('escapeNestedQuery', () => {
  it('should escape the query of a nested url that starts with a host', () => {
    const value = 'https://www.facebook.com/plugins/video.php?href=www.facebook.com/watch/?v=12'
    const expected =
      'https://www.facebook.com/plugins/video.php?href=www.facebook.com/watch/%3Fv=12'

    expect(escapeNestedQuery(value)).toBe(expected)
  })

  it('should escape the query of a nested url that starts with a slash', () => {
    const value = 'https://www.facebook.com/plugins/video.php?href=/watch/?v=12'
    const expected = 'https://www.facebook.com/plugins/video.php?href=/watch/%3Fv=12'

    expect(escapeNestedQuery(value)).toBe(expected)
  })

  it('should escape the query of a nested url whose scheme misses its colon', () => {
    const value = 'https://example.com/player?url=https//example.net/watch/?v=12'
    const expected = 'https://example.com/player?url=https//example.net/watch/%3Fv=12'

    expect(escapeNestedQuery(value)).toBe(expected)
  })

  it('should escape the query of every nested url', () => {
    const value = 'https://example.com/player?url=example.net/a?v=1&poster=example.net/b?w=2'
    const expected = 'https://example.com/player?url=example.net/a%3Fv=1&poster=example.net/b%3Fw=2'

    expect(escapeNestedQuery(value)).toBe(expected)
  })

  const keptUrls: Array<string> = [
    'https://example.com/player?v=12?autoplay=1',
    'https://player.vimeo.com/video/12345?title=0/?h=abcdef',
    'https://example.com/player?url=https://example.net/watch/?v=12',
    'https://example.com/player?url=www.example.net/watch/',
  ]

  it.each(keptUrls)('should keep %s', (value) => {
    expect(escapeNestedQuery(value)).toBe(value)
  })

  it('should read a long run of parameters with no nested query', () => {
    const value = `https://example.com/player?${'a=b/'.repeat(50_000)}`

    expect(escapeNestedQuery(value)).toBe(value)
  })
})

describe('isMediaWikiFilePage', () => {
  it('should refuse a path that goes on past a long run of colons', () => {
    const value = `https://example.com/wiki/${':'.repeat(200000)}/clip.webm`

    expect(isMediaWikiFilePage(value)).toBe(false)
  })
})

describe('parseMediaWikiFileName', () => {
  it('should refuse a path that goes on past a long run of colons', () => {
    const value = `https://example.com/wiki/${':'.repeat(200000)}/index.php`

    expect(parseMediaWikiFileName(value)).toBeUndefined()
  })
})

describe('resolveOrKeepUrl', () => {
  it('should resolve a relative url against the base', () => {
    const valueUrl = '/img.jpg'
    const baseUrl = 'https://example.com/post/'
    const expectedUrl = 'https://example.com/img.jpg'

    expect(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(expectedUrl)
  })

  it('should resolve a protocol-relative url to the base scheme', () => {
    const valueUrl = '//cdn.example/a.jpg'
    const baseUrl = 'https://example.com'
    const expectedUrl = 'https://cdn.example/a.jpg'

    expect(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(expectedUrl)
  })

  it('should keep an absolute url unchanged', () => {
    const valueUrl = 'https://cdn.example/a.jpg'
    const baseUrl = 'https://example.com'

    expect(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(valueUrl)
  })

  it('should keep a data: url unchanged', () => {
    const valueUrl = 'data:image/png;base64,AAA'
    const baseUrl = 'https://example.com'

    expect(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(valueUrl)
  })

  it('should keep a non-http scheme url unchanged', () => {
    const valueUrl = 'ftp://files.example/a.zip'
    const baseUrl = 'https://example.com'

    expect(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(valueUrl)
  })

  it('should keep a relative url when there is no base', () => {
    const valueUrl = '/img.jpg'

    expect(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl: undefined })).toBe(valueUrl)
  })
})

describe('cleanLoadedUrl', () => {
  it('should return what the cleaner answers for the resolved url', () => {
    const value = '/img.jpg?utm_source=feed'
    const context: TransformContext = {
      ...baseContext,
      baseUrl: 'https://example.com/post/',
      cleanUrlFn: (url) => url.split('?')[0],
    }
    const expected = 'https://example.com/img.jpg'

    expect(cleanLoadedUrl(value, context)).toBe(expected)
  })

  it('should resolve a relative url against the base', () => {
    const valueUrl = '/img.jpg'
    const baseUrl = 'https://example.com/post/'
    const expectedUrl = 'https://example.com/img.jpg'

    expect(cleanLoadedUrl(valueUrl, { ...baseContext, baseUrl })).toBe(expectedUrl)
  })

  it('should drop a relative url when there is no base', () => {
    const valueUrl = '/img.jpg'

    expect(cleanLoadedUrl(valueUrl, { ...baseContext, baseUrl: undefined })).toBeUndefined()
  })

  it('should drop a url whose scheme the resolver refuses', () => {
    const valueUrl = 'javascript:alert(1)'
    const baseUrl = 'https://example.com'

    expect(cleanLoadedUrl(valueUrl, { ...baseContext, baseUrl })).toBeUndefined()
  })

  // A whitespace-only attribute would otherwise resolve to the base url itself, so the element
  // ends up pointing at the article it sits in.
  it('should return undefined for a whitespace-only url', () => {
    const valueUrl = '   '
    const baseUrl = 'https://example.com/post/'

    expect(cleanLoadedUrl(valueUrl, { ...baseContext, baseUrl })).toBeUndefined()
  })

  it('should return undefined for an undefined url', () => {
    const baseUrl = 'https://example.com'

    expect(cleanLoadedUrl(undefined, { ...baseContext, baseUrl })).toBeUndefined()
  })
})

describe('repairUrl', () => {
  it('should fold, collapse, fix the glued query and trim values in one chain', () => {
    const valueUrl = 'https://example.com//album/title&amp;source=gmail&ust= 1 '
    const expectedUrl = 'https://example.com/album/title?source=gmail&ust=1'

    expect(repairUrl(valueUrl)).toBe(expectedUrl)
  })

  it('should read a raw &#038; as the ampersand it escapes', () => {
    const value = 'https://example.com/watch?a=1&#038;b=2'
    const expected = 'https://example.com/watch?a=1&b=2'

    expect(repairUrl(value)).toBe(expected)
  })

  it('should keep a url on another scheme as written, an escaped ampersand included', () => {
    const valueUrl = 'mailto:x@example.com?subject=hi&amp;body=there'

    expect(repairUrl(valueUrl)).toBe(valueUrl)
  })

  it('should keep an ampersand inside a slug as written', () => {
    const valueUrl = 'https://example.com/company/pack-&-cool-ltd'

    expect(repairUrl(valueUrl)).toBe(valueUrl)
  })

  it('should open the query at a bare word after a path ampersand', () => {
    const valueUrl = 'https://example.com/v/abc123&feature'
    const expectedUrl = 'https://example.com/v/abc123?feature'

    expect(repairUrl(valueUrl)).toBe(expectedUrl)
  })

  it('should keep an ampersand in a folder name before a file as written', () => {
    const valueUrl = 'https://example.com/x/a&b/img.jpg'

    expect(repairUrl(valueUrl)).toBe(valueUrl)
  })
})

describe('cleanUrl', () => {
  it('should return what the cleaner answers', () => {
    const valueUrl = 'https://example.com/post?utm_source=feed'
    const cleanUrlFn = (url: string) => url.split('?')[0] ?? url
    const expectedUrl = 'https://example.com/post'

    expect(cleanUrl(valueUrl, { ...baseContext, cleanUrlFn })).toBe(expectedUrl)
  })

  it('should hand the cleaner the repaired and resolved url', () => {
    const value = '/video/123?h=abc&amp;color=fff'
    const context: TransformContext = {
      ...baseContext,
      baseUrl: 'https://player.example.com/post',
      cleanUrlFn: (url) => `${url}#cleaned`,
    }
    const expected = 'https://player.example.com/video/123?h=abc&color=fff#cleaned'

    expect(cleanUrl(value, context)).toBe(expected)
  })

  it('should keep a working url with a stray question mark as written', () => {
    const value = 'https://docs.google.com/document/d/e/2PACX-1vT/pub?embedded=true?widget=1'
    const context: TransformContext = { ...baseContext, cleanUrlFn: (url) => url }

    expect(cleanUrl(value, context)).toBe(value)
  })

  it('should hand the cleaner a refused url as published', () => {
    const value = 'mailto:x@example.com?subject=hi&amp;body=there'
    const context: TransformContext = { ...baseContext, cleanUrlFn: (url) => url }

    expect(cleanUrl(value, context)).toBe(value)
  })

  it('should keep the url when there is no cleaner', () => {
    const valueUrl = 'https://example.com/post?utm_source=feed'

    expect(cleanUrl(valueUrl, { ...baseContext, cleanUrlFn: undefined })).toBe(valueUrl)
  })

  const blankAnswers = ['', ' ']

  it.each(blankAnswers)('should return undefined when the cleaner answers "%s"', (answer) => {
    const value = 'https://example.com/post'
    const context: TransformContext = { ...baseContext, cleanUrlFn: () => answer }

    expect(cleanUrl(value, context)).toBeUndefined()
  })

  it('should return undefined for an undefined url without calling the cleaner', () => {
    let called = false
    const cleanUrlFn = (url: string) => {
      called = true
      return url
    }

    expect(cleanUrl(undefined, { ...baseContext, cleanUrlFn })).toBeUndefined()
    expect(called).toBe(false)
  })
})

describe('repairCarrierUrl', () => {
  it('should open a query glued onto the path', () => {
    const value = 'https://platform.example/v/abc123&hl=en'
    const expected = 'https://platform.example/v/abc123?hl=en'

    expect(repairCarrierUrl(value)).toBe(expected)
  })

  it('should trim whitespace around a query value', () => {
    const value = 'https://platform.example/show?user=123@N03 &tags='
    const expected = 'https://platform.example/show?user=123@N03&tags='

    expect(repairCarrierUrl(value)).toBe(expected)
  })

  it('should trim whitespace around a value the glued query opened', () => {
    const value = 'https://platform.example/v/abc123%20&hl=en'
    const expected = 'https://platform.example/v/abc123?hl=en'

    expect(repairCarrierUrl(value)).toBe(expected)
  })
})
