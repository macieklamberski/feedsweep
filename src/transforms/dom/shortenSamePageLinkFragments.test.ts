import { describe, expect, it } from 'bun:test'
import { parseUrl } from 'trousse'
import { tidyContent } from '../../tidy.js'
import type { MatchUrlFn, TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { shortenSamePageLinkFragments } from './shortenSamePageLinkFragments.js'

const pageContext: TransformContext = { ...baseContext, baseUrl: 'https://example.com/blog/post' }

const unwrapRedirect: MatchUrlFn = (url) => {
  const parsed = parseUrl(url)

  if (parsed?.hostname !== 'redirect.example.org') {
    return url
  }

  return parsed.searchParams.get('u') ?? url
}

describeForEachParser('shortenSamePageLinkFragments', (parseHtml) => {
  const transform = (value: string, context: TransformContext = pageContext) => {
    return applyDomTransforms(parseHtml(value), [shortenSamePageLinkFragments(context)])
  }

  describe('shortens', () => {
    it('should shorten an absolute same-page link to a bare fragment', async () => {
      const value =
        '<p><a href="https://example.com/blog/post#the-system">jump</a></p><p id="the-system">Section.</p>'
      const expected = '<p><a href="#the-system">jump</a></p><p id="the-system">Section.</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should shorten a same-page link when the base url has no scheme', async () => {
      const value =
        '<p><a href="https://example.com/blog/post#sec">jump</a></p><p id="sec">Section.</p>'
      const context: TransformContext = { ...baseContext, baseUrl: 'example.com/blog/post' }
      const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should shorten a protocol-relative same-page link', async () => {
      const value = '<p><a href="//example.com/blog/post#sec">jump</a></p><p id="sec">Section.</p>'
      const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should shorten a link whose fragment is a percent-encoded id', async () => {
      const value =
        '<p><a href="https://example.com/blog/post#%C3%A9t%C3%A9">jump</a></p><p id="été">Section.</p>'
      const expected = '<p><a href="#%C3%A9t%C3%A9">jump</a></p><p id="été">Section.</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should shorten the canonical heading-permalink anchor', async () => {
      const value = html`
        <h2>
          <a name="the-system" href="https://example.com/blog/post#the-system"></a>The system</h2>
      `
      const expected = '<h2><a name="the-system" href="#the-system"></a>The system</h2>'

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('with a query', () => {
    const stripUtmSource = (url: string) => {
      return url.replace('?utm_source=rss', '')
    }

    const queryContext: TransformContext = {
      ...baseContext,
      baseUrl: 'https://example.com/forum/viewtopic.php?p=121494#p121494',
    }

    it('should keep a link to another post named in the query', async () => {
      const value =
        '<p><a href="https://example.com/forum/viewtopic.php?p=114472#p114472">quote</a></p>'

      expect(await transform(value, queryContext)).toEqualHtml(value)
    })

    it('should keep a link that names its page by another param', async () => {
      const value =
        '<p><a href="https://example.com/forum/viewtopic.php?t=33950#p114472">topic</a></p>'

      expect(await transform(value, queryContext)).toEqualHtml(value)
    })

    it('should shorten a link to the post the page query names', async () => {
      const value =
        '<p><a href="https://example.com/forum/viewtopic.php?p=121494#p121494">this post</a></p><p id="p121494">Section.</p>'
      const expected = '<p><a href="#p121494">this post</a></p><p id="p121494">Section.</p>'

      expect(await transform(value, queryContext)).toEqualHtml(expected)
    })

    it('should shorten a link whose params are in another order', async () => {
      const value =
        '<p><a href="https://example.com/post?b=2&amp;a=1#sec">jump</a></p><p id="sec">Section.</p>'
      const context: TransformContext = {
        ...baseContext,
        baseUrl: 'https://example.com/post?a=1&b=2',
      }
      const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should shorten a link when only the page url carries a tracking param', async () => {
      const value = '<p><a href="https://example.com/post#sec">jump</a></p><p id="sec">Section.</p>'
      const context: TransformContext = {
        ...baseContext,
        baseUrl: 'https://example.com/post?utm_source=rss',
        cleanUrlFn: stripUtmSource,
      }
      const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })

    it('should keep a link with a tracking param when the caller has no cleaner', async () => {
      const value = '<p><a href="https://example.com/post?utm_source=rss#sec">jump</a></p>'
      const context: TransformContext = {
        ...baseContext,
        baseUrl: 'https://example.com/post',
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should keep a link to another part of a post split over pages', async () => {
      const value = '<p><a href="https://example.com/post?page=2#sec">jump</a></p>'
      const context: TransformContext = {
        ...baseContext,
        baseUrl: 'https://example.com/post',
      }

      expect(await transform(value, context)).toEqualHtml(value)
    })

    it('should shorten a link when only the link carries a tracking param', async () => {
      const value =
        '<p><a href="https://example.com/post?utm_source=rss#sec">jump</a></p><p id="sec">Section.</p>'
      const context: TransformContext = {
        ...baseContext,
        baseUrl: 'https://example.com/post',
        cleanUrlFn: stripUtmSource,
      }
      const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })
  })

  describe('with a matchUrlFn', () => {
    it('should shorten a same-page link only the matcher unwraps', async () => {
      const value =
        '<p><a href="https://redirect.example.org/?u=https://example.com/blog/post#sec">jump</a></p><p id="sec">Section.</p>'
      const context: TransformContext = { ...pageContext, matchUrlFn: unwrapRedirect }
      const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

      expect(await transform(value, context)).toEqualHtml(expected)
    })
  })

  describe('leaves untouched', () => {
    it('should leave an off-page (different host) fragment link', async () => {
      const value = '<p><a href="https://example.org/page#sec">jump</a></p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave a same-host different-path fragment link', async () => {
      const value = '<p><a href="https://example.com/blog/other-post#sec">jump</a></p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave an already-bare fragment', async () => {
      const value = '<p><a href="#sec">jump</a></p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave a link to a comment the content does not hold', async () => {
      const value =
        '<p>In reply to <a href="https://example.com/blog/post#comment-301959">Anna</a>.</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave a link with no fragment', async () => {
      const value = '<p><a href="https://example.com/blog/post">read</a></p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should no-op when no baseUrl is set', async () => {
      const value = '<p><a href="https://example.com/blog/post#sec">jump</a></p>'

      expect(await transform(value, baseContext)).toEqualHtml(value)
    })
  })

  describe('with sameSiteUrls', () => {
    const siteContext: TransformContext = {
      ...pageContext,
      sameSiteUrls: ['https://example.com/longform'],
    }

    it('should shorten a link to another self page when its target is in the content', async () => {
      const value = html`
        <p>
          <a href="https://example.com/longform#note-1">note</a>
        </p>
        <div id="note-1">The note.</div>
      `
      const expected = '<p><a href="#note-1">note</a></p><div id="note-1">The note.</div>'

      expect(await transform(value, siteContext)).toEqualHtml(expected)
    })

    it('should match an a[name] target as well as an id', async () => {
      const value = html`
        <p>
          <a href="https://example.com/longform#note-1">note</a>
        </p>
        <a name="note-1"></a>
      `
      const expected = '<p><a href="#note-1">note</a></p><a name="note-1"></a>'

      expect(await transform(value, siteContext)).toEqualHtml(expected)
    })

    it('should leave a self-page link whose target is absent from the content', async () => {
      const value = '<p><a href="https://example.com/longform#recent">all posts</a></p>'

      expect(await transform(value, siteContext)).toEqualHtml(value)
    })

    it('should leave a link to a non-self page even when its fragment id is in the content', async () => {
      const value = html`
        <p>
          <a href="https://example.org/passage#note-1">verse</a>
        </p>
        <div id="note-1">The note.</div>
      `

      expect(await transform(value, siteContext)).toEqualHtml(value)
    })
  })

  describe('with a link written wrong', () => {
    it('should shorten a same-page link percent-encoded as a whole', async () => {
      const value =
        '<p><a href="https%3A%2F%2Fexample.com%2Fblog%2Fpost%23sec">jump</a></p><p id="sec">Section.</p>'
      const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  it('should be idempotent', async () => {
    const value = html`
      <h2>
        <a name="sec" href="https://example.com/blog/post#sec"></a>Section</h2>
      <p>
        <a href="https://example.org/page#x">out</a>
      </p>
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})

describeForEachParser('shortenSamePageLinkFragments after the url passes', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.com/blog/post',
      cleanUrlFn: unwrapRedirect,
    })
  }

  it('should shorten a relative same-page link resolveRelativeUrls made absolute', async () => {
    const value = '<p><a href="/blog/post#sec">jump</a></p><p id="sec">Section.</p>'
    const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should shorten a link to a heading that has only a permalink', async () => {
    const value = html`
      <p>
        <a href="https://example.com/blog/post#intro">Intro</a>
      </p>
      <h2>Intro<a class="headerlink" href="https://example.com/blog/post#intro">¶</a></h2>
    `
    const expected = html`
      <p>
        <a href="#intro">Intro</a>
      </p>
      <h2><a id="intro" href="#intro"></a>Intro</h2>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should shorten a same-page link cleanAnchorUrls unwrapped from a redirect', async () => {
    const value =
      '<p><a href="https://redirect.example.org/?u=https%3A%2F%2Fexample.com%2Fblog%2Fpost%23sec">jump</a></p><p id="sec">Section.</p>'
    const expected = '<p><a href="#sec">jump</a></p><p id="sec">Section.</p>'

    expect(await convert(value)).toEqualHtml(expected)
  })
})
