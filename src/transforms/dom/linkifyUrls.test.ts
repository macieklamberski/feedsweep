import { describe, expect, it } from 'bun:test'
import { parseHtml } from '../../parsers/linkedom.js'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { linkifyUrls } from './linkifyUrls.js'

describeForEachParser('linkifyUrls', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [linkifyUrls(context)])
  }

  it('should link bare https URL', async () => {
    const value = '<p>Visit https://example.com for more</p>'
    const expected = '<p>Visit <a href="https://example.com">https://example.com</a> for more</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should link bare http URL', async () => {
    const value = '<p>Visit http://example.com for more</p>'
    const expected = html`
      <p>Visit <a href="http://example.com">http://example.com</a> for more</p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave the text unlinked when the cleaner answers with nothing', async () => {
    const value = '<p>See https://example.com/tracker and more</p>'
    const context: TransformContext = { ...baseContext, cleanUrlFn: () => '' }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should link URL with path and query', async () => {
    const value = '<p>See https://example.com/path?key=value&other=1#hash for details</p>'
    const expected = html`
      <p>See
        <a
          href="https://example.com/path?key=value&other=1#hash"
        >https://example.com/path?key=value&amp;other=1#hash</a>
        for details</p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should link multiple URLs in one paragraph', async () => {
    const value = '<p>See https://example.com and https://example.org</p>'
    const expected = html`
      <p>See <a href="https://example.com">https://example.com</a>
        and <a href="https://example.org">https://example.org</a>
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should link URLs across multiple paragraphs', async () => {
    const value = html`
      <p>See https://example.com</p>
      <p>And https://example.org</p>
    `
    const expected = html`
      <p>See <a href="https://example.com">https://example.com</a>
      </p>
      <p>And <a href="https://example.org">https://example.org</a>
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should link bare URL while preserving existing links', async () => {
    const value = '<p><a href="https://example.com">linked</a> and https://example.org</p>'
    const expected = html`
      <p>
        <a href="https://example.com">linked</a>
        and <a href="https://example.org">https://example.org</a>
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should preserve surrounding text when linkifying', async () => {
    const value = '<p>before https://example.com after</p>'
    const expected = '<p>before <a href="https://example.com">https://example.com</a> after</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should link URL in deeply nested content', async () => {
    const value = '<div><section><p><em>See https://example.com here</em></p></section></div>'
    const expected = html`
      <div>
        <section>
          <p>
            <em>See <a href="https://example.com">https://example.com</a> here</em>
          </p>
        </section>
      </div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should handle URL at start of text node', async () => {
    const value = '<p>https://example.com is a URL</p>'
    const expected = '<p><a href="https://example.com">https://example.com</a> is a URL</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should handle URL at end of text node', async () => {
    const value = '<p>Visit https://example.com</p>'
    const expected = '<p>Visit <a href="https://example.com">https://example.com</a></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should not double-link already linked URL', async () => {
    const value = '<p><a href="https://example.com">https://example.com</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not link protocol-less URL', async () => {
    const value = '<p>Visit example.com for more</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not link protocol-less URL beside a linked one', async () => {
    const value = '<p>Visit example.com or https://example.org</p>'
    const expected = html`
      <p>Visit example.com or <a href="https://example.org">https://example.org</a></p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should not link ftp URL', async () => {
    const value = '<p>Mirror at ftp://example.com/file.zip</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not link email address', async () => {
    const value = '<p>Contact user@example.com</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  const unlinkableTags: Array<string> = [
    'pre',
    'code',
    'kbd',
    'samp',
    'var',
    'noembed',
    'noframes',
    'noscript',
    'script',
    'textarea',
    'title',
    'xmp',
  ]

  it.each(unlinkableTags)('should not link URL inside %s tag', async (tag) => {
    const value = `<${tag}>https://example.com</${tag}>`

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not link URL inside style tag', async () => {
    // Valid CSS (a comment) so jsdom's stylesheet parser stays quiet.
    const value = '<style>/*\nhttps://example.com\n*/</style>'

    expect(await transform(value)).toEqualHtml(value)
  })

  // jsdom keeps an iframe's content as one text node holding the markup, so a link here would
  // nest an anchor inside the href of the one already written.
  it('should not link URL inside an iframe fallback', async () => {
    const value = html`
      <iframe src="https://example.com/player">Listen to <a href="https://example.com/track/1">a track</a></iframe>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not link URL inside nested code within pre', async () => {
    const value = '<pre><code>const url = "https://example.com"</code></pre>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not modify html with no URLs', async () => {
    const value = '<p>No links here</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should handle whitespace-only text nodes', async () => {
    const value = '<p>   </p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should handle empty content', async () => {
    const value = ''

    expect(await transform(value)).toEqualHtml(value)
  })

  describe('cleanUrlFn', () => {
    const withCleanUrlFn: TransformContext = {
      ...baseContext,
      cleanUrlFn: (url) => url.split('?')[0] ?? url,
    }

    it('should clean both the href and the link text of a linkified url', async () => {
      const value = '<p>See https://example.com/post?utm_source=feed for more</p>'
      const expected = html`
        <p>See <a href="https://example.com/post">https://example.com/post</a> for more</p>
      `

      expect(await transform(value, withCleanUrlFn)).toEqualHtml(expected)
    })

    it('should keep the url as written when cleaning changes nothing', async () => {
      const value = '<p>See https://example.com/post for more</p>'
      const expected = html`
        <p>See <a href="https://example.com/post">https://example.com/post</a> for more</p>
      `

      expect(await transform(value, withCleanUrlFn)).toEqualHtml(expected)
    })
  })

  describe('Japanese and Chinese text', () => {
    it('should end a url at a full-width bracket', async () => {
      const value = '<p>（https://www.harp.lg.jp/njPqHJs3）からお申込みください</p>'
      const expected = html`
        <p>（<a href="https://www.harp.lg.jp/njPqHJs3">https://www.harp.lg.jp/njPqHJs3</a>）からお申込みください</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should end a url at a full-width full stop', async () => {
      const value = '<p>见 https://www.example.com/。谢谢</p>'
      const expected =
        '<p>见 <a href="https://www.example.com/">https://www.example.com/</a>。谢谢</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should end a url at a letter after the host', async () => {
      const value = '<p>https://example.comをご覧ください</p>'
      const expected = '<p><a href="https://example.com">https://example.com</a>をご覧ください</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should end a url at a letter after a page file', async () => {
      const value = '<p>http://example.com/therapist.htmlカードでのお支払い</p>'
      const expected = html`
        <p><a href="http://example.com/therapist.html">http://example.com/therapist.html</a>カードでのお支払い</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should link both urls with only a comma between them', async () => {
      const value = '<p>https://example.com/、https://example.org/b/，谢谢</p>'
      const expected = html`
        <p><a href="https://example.com/">https://example.com/</a>、<a
          href="https://example.org/b/"
        >https://example.org/b/</a>，谢谢</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a letter in a path', async () => {
      const value = '<p>https://ja.wikipedia.org/wiki/マイクロカーネル を参照</p>'
      const expected = html`
        <p><a
          href="https://ja.wikipedia.org/wiki/マイクロカーネル"
        >https://ja.wikipedia.org/wiki/マイクロカーネル</a> を参照</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should end a url at an opening bracket after the host', async () => {
      const value = '<p>https://example.com（公式サイト）</p>'
      const expected = '<p><a href="https://example.com">https://example.com</a>（公式サイト）</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep an opening bracket that starts a path segment', async () => {
      const value = '<p>https://example.com/entry/2020/06/01/【限定】オープン です</p>'
      const expected = html`
        <p><a
          href="https://example.com/entry/2020/06/01/【限定】オープン"
        >https://example.com/entry/2020/06/01/【限定】オープン</a> です</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a letter in a host', async () => {
      const value = '<p>https://www.日本語.jp/ です</p>'
      const expected = '<p><a href="https://www.日本語.jp/">https://www.日本語.jp/</a> です</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a host that mixes Latin and Han letters after www', async () => {
      const value = '<p>https://www.web制作.example/ です</p>'
      const expected =
        '<p><a href="https://www.web制作.example/">https://www.web制作.example/</a> です</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should end a url at a letter after a host with www', async () => {
      const value = '<p>https://www.example.comをご覧ください</p>'
      const expected =
        '<p><a href="https://www.example.com">https://www.example.com</a>をご覧ください</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a full-width colon in a path', async () => {
      const value = '<p>https://zh.wikipedia.org/wiki/Re：從零開始的異世界生活 是</p>'
      const expected = html`
        <p><a
          href="https://zh.wikipedia.org/wiki/Re：從零開始的異世界生活"
        >https://zh.wikipedia.org/wiki/Re：從零開始的異世界生活</a> 是</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a comma in a path', async () => {
      const value = '<p>https://ja.wikipedia.org/wiki/1987、ある闘いの真実 を参照</p>'
      const expected = html`
        <p><a
          href="https://ja.wikipedia.org/wiki/1987、ある闘いの真実"
        >https://ja.wikipedia.org/wiki/1987、ある闘いの真実</a> を参照</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should read a long run of urls with no space between them', async () => {
      const value = `<p>${'https://example.com/a/、'.repeat(20000)}</p>`
      const result = await transform(value)

      expect(result.split('<a ')).toHaveLength(20001)
    })
  })

  it('should be idempotent', async () => {
    const value = '<p>Visit https://example.com for more</p>'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})

// linkedom only: jsdom's serializer is itself superlinear in nesting depth, so it
// can't round-trip a document this deep regardless of the transform.
describe('linkifyUrls with deep nesting', () => {
  it('should not overflow the stack on a deeply nested document', async () => {
    const value = `${'<div>'.repeat(40000)}visit https://example.com${'</div>'.repeat(40000)}`
    const result = await applyDomTransforms(parseHtml(value), [linkifyUrls(baseContext)])

    expect(result).toContain('<a href="https://example.com">')
  })
})
