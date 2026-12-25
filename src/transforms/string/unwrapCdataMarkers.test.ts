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

  it('should keep a mid-content marker as text', () => {
    const value = 'Here is an example: <![CDATA[raw text]]> in XML.'
    const expected = 'Here is an example: &lt;![CDATA[raw text]]> in XML.'

    expect(transform(value)).toBe(expected)
  })

  it('should keep a marker that ends the value but does not start it as text', () => {
    const value = 'Here is an example: <![CDATA[raw text]]>'
    const expected = 'Here is an example: &lt;![CDATA[raw text]]>'

    expect(transform(value)).toBe(expected)
  })

  it('should unwrap a wrapper that does not span the whole value', () => {
    const value = '<![CDATA[Lead paragraph]]><p>more</p>'
    const expected = 'Lead paragraph<p>more</p>'

    expect(transform(value)).toBe(expected)
  })

  it('should unwrap every block of a value that opens with one', () => {
    const value = '<![CDATA[first part]]> middle <![CDATA[last part]]>'
    const expected = 'first part middle last part'

    expect(transform(value)).toBe(expected)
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

  it('should keep a marker quoted inside a wrapper as text', () => {
    const value = '<![CDATA[<code>"<![CDATA["</code>'
    const expected = '<code>"&lt;![CDATA["</code>'

    expect(transform(value)).toBe(expected)
  })

  it('should leave the markers of a script behind a block comment alone', () => {
    const value = '/*<![CDATA[*/ showAd("RM"); /*]]>*/ Story text'

    expect(transform(value)).toBe(value)
  })

  it('should leave the markers of a script behind a line comment alone', () => {
    const value = '// <![CDATA[\nshowAd("RM");\n// ]]> Story text'

    expect(transform(value)).toBe(value)
  })

  it('should leave a marker inside a script alone', () => {
    const value = '<p>Text</p><script><!--//--><![CDATA[//><!-- show(); //--><!]]></script>'

    expect(transform(value)).toBe(value)
  })

  it('should leave a marker inside an unclosed style alone', () => {
    const value = '<p>Text</p><style><!--/*--><![CDATA[/* ><!--*/ p { margin: 0 }'

    expect(transform(value)).toBe(value)
  })

  it('should keep a marker after a script as text', () => {
    const value = '<script>show()</script>Example: <![CDATA[raw text]]>'
    const expected = '<script>show()</script>Example: &lt;![CDATA[raw text]]>'

    expect(transform(value)).toBe(expected)
  })

  it('should handle many blocks', () => {
    const value = '<![CDATA[]]>'.repeat(40000)

    expect(transform(value)).toBe('')
  })

  it('should handle many unclosed scripts before a marker', () => {
    const value = `a${'<script'.repeat(60000)}<![CDATA[`

    expect(transform(value)).toBe(value)
  })

  it('should handle a long run of spaces behind a slash pair', () => {
    const value = `//${' '.repeat(400000)}<![CDATA[`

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
