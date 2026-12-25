import { describe, expect, it } from 'bun:test'
import { tidyContent } from '../../tidy.js'
import { baseContext, describeForEachParser } from '../../utils/tests.js'
import { unwrapCdataMarkers } from './unwrapCdataMarkers.js'

describe('unwrapCdataMarkers', () => {
  const transform = unwrapCdataMarkers(baseContext)

  it('should unwrap a whole-value CDATA wrapper', () => {
    expect(transform('<![CDATA[<p>article</p>]]>')).toBe('<p>article</p>')
  })

  it('should unwrap a plain-text whole-value wrapper', () => {
    expect(transform('<![CDATA[Some summary text]]>')).toBe('Some summary text')
  })

  it('should unwrap when surrounded only by whitespace', () => {
    expect(transform('\n  <![CDATA[<p>body</p>]]>\n')).toBe('<p>body</p>')
  })

  it('should preserve whitespace inside the wrapper', () => {
    expect(transform('<![CDATA[ <p>body</p> ]]>')).toBe(' <p>body</p> ')
  })

  it('should leave a mid-content marker alone', () => {
    const value = 'Here is an example: <![CDATA[raw text]]> in XML.'

    expect(transform(value)).toBe(value)
  })

  it('should leave a marker that ends the value but does not start it', () => {
    const value = 'Here is an example: <![CDATA[raw text]]>'

    expect(transform(value)).toBe(value)
  })

  it('should unwrap a wrapper that does not span the whole value', () => {
    const value = '<![CDATA[Lead paragraph]]><p>more</p>'
    const expected = 'Lead paragraph<p>more</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should leave multiple blocks alone', () => {
    const value = '<![CDATA[first part]]>middle<![CDATA[last part]]>'

    expect(transform(value)).toBe(value)
  })

  it('should unwrap an unterminated wrapper', () => {
    const value = '<![CDATA[<p>unterminated</p>'
    const expected = '<p>unterminated</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should unwrap an unterminated wrapper inside the first paragraph', () => {
    const value = '<p>\t<![CDATA[Summary text</p><p>more</p>'
    const expected = '<p>\tSummary text</p><p>more</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should unwrap a wrapper whose end is escaped', () => {
    const value = '<![CDATA[<p>body</p>]]&gt;'
    const expected = '<p>body</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should keep an escaped end quoted inside a closed wrapper', () => {
    const value = '<![CDATA[<code>]]&gt;</code>]]>'
    const expected = '<code>]]&gt;</code>'

    expect(transform(value)).toBe(expected)
  })

  it('should keep an unterminated marker quoted in code as text', () => {
    const value = '<p>Text</p><code>"<![CDATA["</code><p>more</p>'
    const expected = '<p>Text</p><code>"&lt;![CDATA["</code><p>more</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should keep an unterminated marker quoted in preformatted text as text', () => {
    const value = '<PRE>"<![CDATA["</PRE><p>more</p>'
    const expected = '<PRE>"&lt;![CDATA["</PRE><p>more</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should leave a terminated marker quoted in code alone', () => {
    const value = '<code><![CDATA[raw text]]></code>'

    expect(transform(value)).toBe(value)
  })

  it('should leave an unterminated marker behind closed code alone', () => {
    const value = '<pre><code>text</code></pre>//<![CDATA[\nshowAd()'

    expect(transform(value)).toBe(value)
  })

  it('should leave a doubly wrapped value alone', () => {
    const value = '<![CDATA[<![CDATA[<p>Hi</p>]]>]]>'

    expect(transform(value)).toBe(value)
  })

  it('should leave a wrapper followed by the markers of a script alone', () => {
    const value = '<![CDATA[Lead]]> /*<![CDATA[*/ showAd() /*]]>*/'

    expect(transform(value)).toBe(value)
  })

  it('should leave a wrapped script with its own markers alone', () => {
    const value = '<![CDATA[<script>//<![CDATA[\nshowAd()\n//]]></script>]]>'

    expect(transform(value)).toBe(value)
  })

  it('should leave the markers of a script without its tag alone', () => {
    const value = '<!--//--><![CDATA[//><!--\nshowAd()\n//--><!]]>'

    expect(transform(value)).toBe(value)
  })

  it('should leave the markers of a style without its tag alone', () => {
    const value = '<!--/*--><![CDATA[/*><!--*/\np { margin: 0 }\n/*]]>*/-->'

    expect(transform(value)).toBe(value)
  })

  it('should leave a marker inside an svg alone', () => {
    const value = '<svg><text><![CDATA[Label]]></text></svg>'

    expect(transform(value)).toBe(value)
  })

  it('should leave a marker inside raw text alone', () => {
    const value = '<xmp><![CDATA[raw text]]></xmp>'

    expect(transform(value)).toBe(value)
  })

  it('should leave content without markers alone', () => {
    const value = '<p>plain content</p>'

    expect(transform(value)).toBe(value)
  })

  it('should handle an empty wrapper', () => {
    expect(transform('<![CDATA[]]>')).toBe('')
  })

  it('should handle empty input', () => {
    expect(transform('')).toBe('')
  })

  it('should be idempotent on already-unwrapped content', async () => {
    expect(await transform(await transform('<![CDATA[<p>body</p>]]>'))).toBe('<p>body</p>')
  })
})

describeForEachParser('unwrapCdataMarkers before parsing', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, { parseHtmlFn: parseHtml, baseUrl: 'https://example.com/post' })
  }

  it('should keep the content of a whole-value CDATA block', async () => {
    const value = '<![CDATA[<p>Hello</p>]]>'
    const expected = '<p>Hello</p>'

    expect(await convert(value)).toBe(expected)
  })

  it('should keep the text after a marker quoted in code', async () => {
    const value = '<pre><code>text.startsWith("<![CDATA[")</code></pre><p>The rest.</p>'
    const expected = '<pre><code>text.startsWith("&lt;![CDATA[")</code></pre><p>The rest.</p>'

    expect(await convert(value)).toBe(expected)
  })

  it('should keep the content of an unterminated wrapper', async () => {
    const value = '<![CDATA[<p>Hello</p><p>The rest.</p>'
    const expected = '<p>Hello</p><p>The rest.</p>'

    expect(await convert(value)).toBe(expected)
  })
})
