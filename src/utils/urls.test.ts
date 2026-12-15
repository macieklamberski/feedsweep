import { describe, expect, it } from 'bun:test'
import { isHostOf } from 'trousse'
import { baseContext } from '../tests.js'
import type { TransformContext } from '../types.js'
import {
  cleanMatchUrl,
  cleanUrl,
  getUrlHooks,
  parseUrlOnHosts,
  prepareUrl,
  repairCarrierUrl,
  repairUrl,
  resolveOrDropUrl,
  resolveOrKeepUrl,
  resolveRepairedUrl,
} from './urls.js'

describe('parseUrlOnHosts', () => {
  const hosts = ['platform.example', 'other.example']

  it('should return the parsed url when it is on one of the hosts', () => {
    const value = 'https://platform.example/watch/123?v=1'
    const pathname = parseUrlOnHosts(value, hosts)?.pathname

    expect(pathname).toBe('/watch/123')
  })

  it('should accept a subdomain of a host', () => {
    const value = 'https://open.platform.example/track/123'
    const hostname = parseUrlOnHosts(value, hosts)?.hostname

    expect(hostname).toBe('open.platform.example')
  })

  it('should accept a listed host with an exact host check', () => {
    const value = 'https://platform.example/watch/123'
    const hostname = parseUrlOnHosts(value, hosts, isHostOf)?.hostname

    expect(hostname).toBe('platform.example')
  })

  it('should return undefined for a subdomain with an exact host check', () => {
    const value = 'https://cdn.platform.example/watch/123'

    expect(parseUrlOnHosts(value, hosts, isHostOf)).toBeUndefined()
  })

  it('should read a scheme followed by one slash as the host, not a path on the base', () => {
    const value = 'https:/platform.example/watch/123'
    const hostname = parseUrlOnHosts(value, hosts)?.hostname

    expect(hostname).toBe('platform.example')
  })

  it('should accept a protocol-relative url on a host', () => {
    const value = '//platform.example/watch/123'
    const hostname = parseUrlOnHosts(value, hosts)?.hostname

    expect(hostname).toBe('platform.example')
  })

  it('should trim whitespace around a query value', () => {
    const value = 'https://platform.example/watch?v=123 &t=10'
    const videoId = parseUrlOnHosts(value, hosts)?.searchParams.get('v')

    expect(videoId).toBe('123')
  })

  it('should trim whitespace around a path segment', () => {
    const value = 'https://platform.example/watch/123%20'
    const pathname = parseUrlOnHosts(value, hosts)?.pathname

    expect(pathname).toBe('/watch/123')
  })

  it('should repair a query glued onto the path after the host check', () => {
    const value = 'https://platform.example/v/123&t=6s'
    const parsed = parseUrlOnHosts(value, hosts)

    expect(parsed?.pathname).toBe('/v/123')
    expect(parsed?.searchParams.get('t')).toBe('6s')
  })

  it('should collapse a run of slashes in the path', () => {
    const value = 'https://platform.example//watch//123'
    const pathname = parseUrlOnHosts(value, hosts)?.pathname

    expect(pathname).toBe('/watch/123')
  })

  it('should hand a parsed url back once its host is checked', () => {
    const value = new URL('https://platform.example/v/123&t=6s')

    expect(parseUrlOnHosts(value, hosts)).toBe(value)
    expect(parseUrlOnHosts(new URL('https://elsewhere.example/v/1'), hosts)).toBeUndefined()
  })

  it('should fold a twice-escaped ampersand before the next parameter', () => {
    const value = 'https://platform.example/watch?v=123&amp;amp;key=abc'
    const key = parseUrlOnHosts(value, hosts)?.searchParams.get('key')

    expect(key).toBe('abc')
  })

  it('should fold an ampersand WordPress wrote as a percent-encoded entity', () => {
    const value = 'https://platform.example/watch?v=123&%23038;key=abc'
    const key = parseUrlOnHosts(value, hosts)?.searchParams.get('key')

    expect(key).toBe('abc')
  })

  it('should fold a percent-encoded WordPress ampersand a twice-escaped feed wrote', () => {
    const value = 'https://platform.example/watch?v=123&amp;%23038;key=abc'
    const key = parseUrlOnHosts(value, hosts)?.searchParams.get('key')

    expect(key).toBe('abc')
  })

  it('should return undefined for a url on another host', () => {
    expect(parseUrlOnHosts('https://elsewhere.example/watch/123', hosts)).toBeUndefined()
  })

  it('should return undefined for a host that only ends with the name', () => {
    expect(parseUrlOnHosts('https://notplatform.example/watch/123', hosts)).toBeUndefined()
  })

  it('should return undefined for a relative path', () => {
    expect(parseUrlOnHosts('/watch/123', hosts)).toBeUndefined()
  })

  it('should return undefined for an unparseable url', () => {
    expect(parseUrlOnHosts('http://[', hosts)).toBeUndefined()
  })

  it('should return undefined for an empty or undefined url', () => {
    expect(parseUrlOnHosts('', hosts)).toBeUndefined()
    expect(parseUrlOnHosts(undefined, hosts)).toBeUndefined()
  })
})

describe('resolveOrKeepUrl', () => {
  it('should resolve a relative url against the base', () => {
    const valueUrl = '/img.jpg'
    const baseUrl = 'https://example.com/post/'
    const expectedUrl = 'https://example.com/img.jpg'

    expect<string | undefined>(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      expectedUrl,
    )
  })

  it('should resolve a protocol-relative url to the base scheme', () => {
    const valueUrl = '//cdn.example/a.jpg'
    const baseUrl = 'https://example.com'
    const expectedUrl = 'https://cdn.example/a.jpg'

    expect<string | undefined>(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      expectedUrl,
    )
  })

  it('should keep an absolute url unchanged', () => {
    const valueUrl = 'https://cdn.example/a.jpg'
    const baseUrl = 'https://example.com'

    expect<string | undefined>(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      valueUrl,
    )
  })

  it('should keep a data: url unchanged', () => {
    const valueUrl = 'data:image/png;base64,AAA'
    const baseUrl = 'https://example.com'

    expect<string | undefined>(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      valueUrl,
    )
  })

  it('should keep a non-http scheme url unchanged', () => {
    const valueUrl = 'ftp://files.example/a.zip'
    const baseUrl = 'https://example.com'

    expect<string | undefined>(resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      valueUrl,
    )
  })

  it('should keep a relative url when there is no base', () => {
    const valueUrl = '/img.jpg'

    expect<string | undefined>(
      resolveOrKeepUrl(valueUrl, { ...baseContext, baseUrl: undefined }),
    ).toBe(valueUrl)
  })

  it('should return undefined for an undefined url', () => {
    const baseUrl = 'https://example.com'

    expect<string | undefined>(
      resolveOrKeepUrl(undefined, { ...baseContext, baseUrl }),
    ).toBeUndefined()
  })
})

describe('getUrlHooks', () => {
  it('should compose again when the cleanUrlFn changes in place', () => {
    const context: TransformContext = { ...baseContext, cleanUrlFn: (url) => `${url}#first` }
    const value = 'https://example.com/post'
    const expected = 'https://example.com/post#second'

    getUrlHooks(context)
    context.cleanUrlFn = (url) => `${url}#second`
    const hooks = getUrlHooks(context)

    expect<string>(hooks.cleanUrl(value)).toBe(expected)
  })

  it('should compose again when the matchUrlFn changes in place', () => {
    const context: TransformContext = { ...baseContext, matchUrlFn: (url) => `${url}#first` }
    const value = 'https://example.com/post'
    const expected = 'https://example.com/post#second'

    getUrlHooks(context)
    context.matchUrlFn = (url) => `${url}#second`
    const hooks = getUrlHooks(context)

    expect<string>(hooks.matchUrl(value)).toBe(expected)
  })

  it('should compose again when the resolveUrlFn changes in place', () => {
    const context: TransformContext = {
      ...baseContext,
      baseUrl: 'https://example.com/post',
      resolveUrlFn: () => 'https://example.com/first',
    }
    const value = '/media'
    const expected = 'https://example.com/second'

    getUrlHooks(context)
    context.resolveUrlFn = () => 'https://example.com/second'
    const hooks = getUrlHooks(context)

    expect<string | undefined>(hooks.repairAndResolveUrl(value, context.baseUrl)).toBe(expected)
  })
})

describe('resolveRepairedUrl', () => {
  it('should resolve a relative url against the base with no second repair', () => {
    const valueUrl = '/search?q=&lt;b'
    const baseUrl = 'https://example.com/post/'
    const expectedUrl = 'https://example.com/search?q=&lt;b'

    expect<string | undefined>(resolveRepairedUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      expectedUrl,
    )
  })

  it('should keep a relative url when there is no base', () => {
    const valueUrl = '/img.jpg'

    expect<string | undefined>(
      resolveRepairedUrl(valueUrl, { ...baseContext, baseUrl: undefined }),
    ).toBe(valueUrl)
  })

  it('should keep an absolute url as given', () => {
    const valueUrl = 'https://cdn.example.com/search?q=&lt;b'
    const baseUrl = 'https://example.com/post/'

    expect<string | undefined>(resolveRepairedUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      valueUrl,
    )
  })
})

describe('resolveOrDropUrl', () => {
  it('should resolve a relative url against the base', () => {
    const valueUrl = '/img.jpg'
    const baseUrl = 'https://example.com/post/'
    const expectedUrl = 'https://example.com/img.jpg'

    expect<string | undefined>(resolveOrDropUrl(valueUrl, { ...baseContext, baseUrl })).toBe(
      expectedUrl,
    )
  })

  it('should drop a relative url when there is no base', () => {
    const valueUrl = '/img.jpg'

    expect<string | undefined>(
      resolveOrDropUrl(valueUrl, { ...baseContext, baseUrl: undefined }),
    ).toBeUndefined()
  })

  it('should drop a url whose scheme the resolver refuses', () => {
    const valueUrl = 'javascript:alert(1)'
    const baseUrl = 'https://example.com'

    expect<string | undefined>(
      resolveOrDropUrl(valueUrl, { ...baseContext, baseUrl }),
    ).toBeUndefined()
  })

  // A whitespace-only attribute would otherwise resolve to the base url itself, so the element
  // ends up pointing at the article it sits in.
  it('should return undefined for a whitespace-only url', () => {
    const valueUrl = '   '
    const baseUrl = 'https://example.com/post/'

    expect<string | undefined>(
      resolveOrDropUrl(valueUrl, { ...baseContext, baseUrl }),
    ).toBeUndefined()
  })

  it('should return undefined for an undefined url', () => {
    const baseUrl = 'https://example.com'

    expect<string | undefined>(
      resolveOrDropUrl(undefined, { ...baseContext, baseUrl }),
    ).toBeUndefined()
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

  it('should hand the cleaner the url the composed repair answers', () => {
    const valueUrl = 'https://example.com/search?q=caf&eacute;'
    const cleanUrlFn = (url: string) => url
    const expectedUrl = 'https://example.com/search?q=café'

    expect(cleanUrl(valueUrl, { ...baseContext, cleanUrlFn })).toBe(expectedUrl)
  })

  it('should keep the url when there is no cleaner', () => {
    const valueUrl = 'https://example.com/post?utm_source=feed'

    expect(cleanUrl(valueUrl, { ...baseContext, cleanUrlFn: undefined })).toBe(valueUrl)
  })

  // A cleaner that answers with an empty string has not answered. Taking it literally would put
  // an empty href on the element, which is a link back to the reader's own page.
  it('should keep the url when the cleaner answers with nothing', () => {
    const valueUrl = 'https://example.com/post'
    const cleanUrlFn = () => ''

    expect(cleanUrl(valueUrl, { ...baseContext, cleanUrlFn })).toBe(valueUrl)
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

describe('cleanMatchUrl', () => {
  it('should hand the matcher the url the composed repair answers', () => {
    const valueUrl = 'https://example.com/search?q=caf&eacute;'
    const matchUrlFn = (url: string) => url
    const expectedUrl = 'https://example.com/search?q=café'

    expect(cleanMatchUrl(valueUrl, { ...baseContext, matchUrlFn })).toBe(expectedUrl)
  })

  it('should repair the url through the default repair with no context', () => {
    const valueUrl = 'https://example.com/search?q=caf&eacute;'
    const expectedUrl = 'https://example.com/search?q=café'

    expect(cleanMatchUrl(valueUrl)).toBe(expectedUrl)
  })
})

describe('prepareUrl', () => {
  it('should resolve the url before cleaning it', () => {
    const valueUrl = '/media/poster.jpg?utm_source=feed'
    const baseUrl = 'https://example.com/post'
    const cleanUrlFn = (url: string) => url.split('?')[0] ?? url
    const expectedUrl = 'https://example.com/media/poster.jpg'

    expect(prepareUrl(valueUrl, { ...baseContext, baseUrl, cleanUrlFn })).toBe(expectedUrl)
  })

  it('should hand a relative url to the cleaner repaired once', () => {
    const value = '//cdn.example.com//media//poster.jpg?utm_source=feed'
    const cleanUrlFn = (url: string) => {
      return url === 'https://cdn.example.com//media//poster.jpg?utm_source=feed'
        ? 'https://cdn.example.com//media//poster.jpg'
        : url
    }
    const context: TransformContext = {
      ...baseContext,
      baseUrl: 'https://example.com/post',
      cleanUrlFn,
    }
    const expected = 'https://cdn.example.com//media//poster.jpg'

    expect(prepareUrl(value, context)).toBe(expected)
  })

  it('should return undefined for an undefined url', () => {
    expect(prepareUrl(undefined, baseContext)).toBeUndefined()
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
