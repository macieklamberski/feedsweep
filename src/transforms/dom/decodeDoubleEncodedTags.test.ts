import { describe, expect, it } from 'bun:test'
import { parseHtml } from '../../parsers/linkedom.js'
import type { TransformContext } from '../../types.js'
import { rawTextElements } from '../../utils/dom.js'
import { baseContext, describeForEachParser, html, queryElement } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { decodeDoubleEncodedTags } from './decodeDoubleEncodedTags.js'

describeForEachParser('decodeDoubleEncodedTags', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [decodeDoubleEncodedTags(context)])
  }

  describe('decodes whole escaped fragments', () => {
    it('should decode an escaped element that is a real block’s whole content', async () => {
      const value = '<p>&lt;b&gt;important&lt;/b&gt;</p>'

      expect(await transform(value)).toEqualHtml('<p><b>important</b></p>')
    })

    it('should decode a fully escaped body', async () => {
      const value = '&lt;p&gt;Hello world&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml('<p>Hello world</p>')
    })

    it('should decode multiple escaped block elements', async () => {
      const value = '&lt;p&gt;One.&lt;/p&gt;&lt;p&gt;Two.&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml('<p>One.</p><p>Two.</p>')
    })

    it('should decode escaped fragments in separate real elements', async () => {
      const value = '<p>&lt;b&gt;One&lt;/b&gt;</p><p>&lt;b&gt;Two&lt;/b&gt;</p>'

      expect(await transform(value)).toEqualHtml('<p><b>One</b></p><p><b>Two</b></p>')
    })

    it('should decode an escaped link with attributes and text', async () => {
      const value = '&lt;p&gt;&lt;a href="https://example.com"&gt;link&lt;/a&gt;&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml('<p><a href="https://example.com">link</a></p>')
    })

    it('should decode an escaped fragment containing SVG markup', async () => {
      const value =
        '&lt;p&gt;icon &lt;svg viewBox="0 0 16 16"&gt;&lt;path d="M0 0h16v16H0z"&gt;&lt;/path&gt;&lt;/svg&gt;&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml(
        '<p>icon <svg viewBox="0 0 16 16"><path d="M0 0h16v16H0z"></path></svg></p>',
      )
    })

    it('should decode an escaped fragment containing a custom element', async () => {
      const value =
        '&lt;p&gt;&lt;lite-youtube videoid="dQw4w9WgXcQ"&gt;&lt;/lite-youtube&gt;&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml(
        '<p><lite-youtube videoid="dQw4w9WgXcQ"></lite-youtube></p>',
      )
    })

    it('should decode an escaped fragment containing an obsolete element', async () => {
      const value = '&lt;center&gt;&lt;font color="red"&gt;hello&lt;/font&gt;&lt;/center&gt;'

      expect(await transform(value)).toEqualHtml('<center><font color="red">hello</font></center>')
    })

    it('should decode a whole escaped page that opens with a doctype', async () => {
      const value =
        '&lt;/div&gt;\n&lt;!DOCTYPE html&gt;\n&lt;p&gt;Kosakata alat kesehatan dalam bahasa Jepang.&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml(
        '\n\n<p>Kosakata alat kesehatan dalam bahasa Jepang.</p>',
      )
    })
  })

  describe('strips an escaped paragraph pair around real elements', () => {
    it('should drop the escaped tags and keep the elements between them', async () => {
      const value = html`
        <p>&lt;p&gt;The post <a href="https://example.com/news/burrito">Burrito news</a> first appeared on <a href="https://example.com">Example</a>.&lt;/p&gt;</p>
      `
      const expected = html`
        <p>The post <a href="https://example.com/news/burrito">Burrito news</a> first appeared on <a href="https://example.com">Example</a>.</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should drop an escaped opening tag after leading whitespace', async () => {
      const value =
        '<p>\n  &lt;p&gt;The post <a href="https://example.com">Example</a>.&lt;/p&gt;</p>'
      const expected = '<p>The post <a href="https://example.com">Example</a>.</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should drop an escaped closing tag before trailing whitespace', async () => {
      const value =
        '<p>&lt;p&gt;The post <a href="https://example.com">Example</a>.&lt;/p&gt;\n  </p>'
      const expected = '<p>The post <a href="https://example.com">Example</a>.</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should leave an escaped pair that does not open with a paragraph', async () => {
      const value = '<p>&lt;b&gt;The post <a href="https://example.com">Example</a>.&lt;/p&gt;</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave an escaped paragraph tag with no closing pair', async () => {
      const value = '<p>&lt;p&gt;The post <a href="https://example.com">Example</a> ends here.</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave an escaped opening tag that does not start the paragraph', async () => {
      const value =
        '<p>Open with &lt;p&gt; as <a href="https://example.com/docs">the docs</a> show, close with &lt;/p&gt;</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave an escaped closing tag that does not end the paragraph', async () => {
      const value =
        '<p>&lt;p&gt;Open as <a href="https://example.com/docs">the docs</a> show, close with &lt;/p&gt; last.</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should leave an escaped pair with no element between its tags', async () => {
      const value =
        '<p>&lt;p&gt;Paste the snippet after &lt;blogpost&gt; in the template.&lt;/p&gt;</p>'

      expect(await transform(value)).toEqualHtml(value)
    })
  })

  describe('leaves ambiguous content as text', () => {
    it('should not decode an escaped tag embedded in prose', async () => {
      const value = '<p>Build &lt;a href="/products"&gt;eight products&lt;/a&gt; today.</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode a tag mentioned in a heading', async () => {
      const value = '<h2>Use &lt;video&gt;</h2>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode a backtick-wrapped tag', async () => {
      const value = '<p>example: `&lt;img src=picture.png&gt;`</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode a lone self-closing tag', async () => {
      const value = '<p>&lt;br/&gt;</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode a stray closing tag', async () => {
      const value = '<div>&lt;/pre&gt;</div>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode non-HTML markup', async () => {
      const value =
        '&lt;dependency&gt;&lt;groupId&gt;org.example&lt;/groupId&gt;&lt;/dependency&gt;'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode an unknown tag name', async () => {
      const value = '&lt;widget&gt;content&lt;/widget&gt;'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode a fragment containing command placeholders', async () => {
      const value = '&lt;p&gt;Run ssh &lt;user&gt;@&lt;host&gt; to connect.&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode a fragment containing code generics', async () => {
      const value = '&lt;p&gt;Store items in Vec&lt;T&gt; for speed.&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode an angle-bracketed url', async () => {
      const value = '<p>see &lt;https://example.com/path&gt; for more</p>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not modify plain text without tags', async () => {
      const value = 'Just plain text with no tags'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not modify content with only real HTML tags', async () => {
      const value = '<p>Build <a href="/products">eight products</a>.</p>'

      expect(await transform(value)).toEqualHtml(value)
    })
  })

  describe('respects opaque elements', () => {
    it('should not decode an escaped fragment inside a real code element', async () => {
      const value = '<code>&lt;p&gt;example&lt;/p&gt;</code>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not decode an escaped fragment inside a real pre element', async () => {
      const value = '<pre>&lt;div&gt;&lt;span&gt;x&lt;/span&gt;&lt;/div&gt;</pre>'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should decode outside a code element but not inside it', async () => {
      const value = '<p>&lt;b&gt;bold&lt;/b&gt;</p><code>&lt;b&gt;code&lt;/b&gt;</code>'

      expect(await transform(value)).toEqualHtml(
        '<p><b>bold</b></p><code>&lt;b&gt;code&lt;/b&gt;</code>',
      )
    })

    it('should not strip an escaped paragraph pair inside a real pre element', async () => {
      const value =
        '<pre><p>&lt;p&gt;The post <a href="https://example.com">Example</a>&lt;/p&gt;</p></pre>'

      expect(await transform(value)).toEqualHtml(value)
    })

    // A parser can keep a raw-text element's content as one text node, and a serializer writes it
    // back raw, so only the element count shows what the transform wrote.
    it.each(rawTextElements)('should not decode tags inside %s', async (tag) => {
      const value = `<${tag}><b>bold</b></${tag}>`
      const parsedCount = parseHtml(value).querySelectorAll('b').length
      const document = parseHtml(value)

      await decodeDoubleEncodedTags(baseContext)(document)

      expect(document.querySelectorAll('b')).toHaveLength(parsedCount)
    })

    it.each(rawTextElements)('should not decode escaped tags inside %s', async (tag) => {
      const value = `<${tag}>&lt;b&gt;bold&lt;/b&gt;</${tag}>`
      const document = parseHtml(value)

      await decodeDoubleEncodedTags(baseContext)(document)

      expect(document.querySelectorAll('b')).toHaveLength(0)
    })
  })

  describe('decodes code blocks but keeps their contents as text', () => {
    it('should decode an escaped pre>code wrapper and re-escape its contents', async () => {
      const value =
        '&lt;pre&gt;&lt;code&gt;&lt;div class="x"&gt;hi&lt;/div&gt;&lt;/code&gt;&lt;/pre&gt;'

      expect(await transform(value)).toEqualHtml(
        '<pre><code>&lt;div class="x"&gt;hi&lt;/div&gt;</code></pre>',
      )
    })

    it('should re-escape the contents of an escaped pre without a code child', async () => {
      const value = '&lt;pre&gt;&lt;span&gt;x&lt;/span&gt;&lt;/pre&gt;'

      expect(await transform(value)).toEqualHtml('<pre>&lt;span&gt;x&lt;/span&gt;</pre>')
    })

    it('should re-escape the contents of inline code in a fragment', async () => {
      const value = '&lt;p&gt;use &lt;code&gt;&lt;b&gt;x&lt;/b&gt;&lt;/code&gt;&lt;/p&gt;'

      expect(await transform(value)).toEqualHtml('<p>use <code>&lt;b&gt;x&lt;/b&gt;</code></p>')
    })

    it('should be idempotent for a code block', async () => {
      const value = '&lt;pre&gt;&lt;code&gt;&lt;div&gt;hi&lt;/div&gt;&lt;/code&gt;&lt;/pre&gt;'
      const once = await transform(value)
      const twice = await transform(once)

      expect(twice).toEqualHtml(once)
    })
  })

  it('should handle an empty string', async () => {
    expect(await transform('')).toEqualHtml('')
  })

  it('should be idempotent', async () => {
    const value = '&lt;p&gt;One.&lt;/p&gt;&lt;p&gt;Two.&lt;/p&gt;'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})

// linkedom only: jsdom's parser is itself superlinear in nesting depth.
describe('decodeDoubleEncodedTags with deep nesting', () => {
  it('should keep the tags inside the outermost of nested code samples as text', async () => {
    const opening = '&lt;pre&gt;'.repeat(4000)
    const closing = '&lt;/pre&gt;'.repeat(4000)
    const document = parseHtml(`<div>${opening}a${closing}</div>`.repeat(40))

    await applyDomTransforms(document, [decodeDoubleEncodedTags(baseContext)])

    expect(document.querySelectorAll('pre')).toHaveLength(40)
  })

  it('should keep the tags inside many code samples in one nested element as text', async () => {
    const opening = '&lt;i&gt;'.repeat(10000)
    const sample = '&lt;code&gt;&lt;b&gt;a&lt;/b&gt;&lt;/code&gt;'
    const samples = '&lt;code&gt;a&lt;/code&gt;'.repeat(500000)
    const closing = '&lt;/i&gt;'.repeat(10000)
    const document = parseHtml(`${opening}${sample}${samples}${closing}`)

    await applyDomTransforms(document, [decodeDoubleEncodedTags(baseContext)])

    expect(queryElement(document, 'code').textContent).toBe('<b>a</b>')
  })
})
