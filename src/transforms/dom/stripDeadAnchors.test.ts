import { expect, it } from 'bun:test'
import { tidyContent } from '../../tidy.js'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { stripDeadAnchors } from './stripDeadAnchors.js'

describeForEachParser('stripDeadAnchors', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [stripDeadAnchors(context)])
  }

  it('should unwrap anchor with empty href', async () => {
    const value = '<p><a href="">click me</a></p>'
    const expected = '<p>click me</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with whitespace-only href', async () => {
    const value = '<p><a href="   ">click me</a></p>'
    const expected = '<p>click me</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with bare hash href', async () => {
    const value = '<p><a href="#">jump</a></p>'
    const expected = '<p>jump</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with javascript: scheme', async () => {
    const value = '<p><a href="javascript:void(0)">action</a></p>'
    const expected = '<p>action</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with javascript: scheme regardless of case', async () => {
    const value = '<p><a href="JavaScript:doStuff()">action</a></p>'
    const expected = '<p>action</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with javascript: scheme that has leading whitespace', async () => {
    const value = '<p><a href=" javascript:void(0)">action</a></p>'
    const expected = '<p>action</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with javascript: scheme split by a tab', async () => {
    const value = '<p><a href="java&#x09;script:void(0)">action</a></p>'
    const expected = '<p>action</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with javascript: scheme after a control character', async () => {
    const value = '<p><a href="&#x01;javascript:void(0)">action</a></p>'
    const expected = '<p>action</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap anchor with bare hash href after a control character', async () => {
    const value = '<p><a href="&#x01;#">jump</a></p>'
    const expected = '<p>jump</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should preserve anchor with a non-breaking space href, a relative path', async () => {
    const value = '<p><a href="&#xa0;">guide</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with relative href that has a space inside javascript:', async () => {
    const value = '<p><a href="java script:void(0)">guide</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with relative href that reads as javascript without its space', async () => {
    const value = '<p><a href="java script.html">guide</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with fragment href pointing to a section', async () => {
    const value = '<p><a href="#section">jump</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with absolute http href', async () => {
    const value = '<p><a href="https://example.com">link</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with mailto: href', async () => {
    const value = '<p><a href="mailto:hi@example.com">email</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor without href attribute (named anchor target)', async () => {
    const value = '<p><a id="top">top</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with name attribute and no href (legacy target)', async () => {
    const value = '<p><a name="top">top</a></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve nested children when unwrapping', async () => {
    const value = '<p><a href="#"><span>boxed</span><strong>bold</strong></a></p>'
    const expected = '<p><span>boxed</span><strong>bold</strong></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should preserve image inside dead anchor', async () => {
    const value = '<a href="javascript:void(0)"><img src="x.jpg"></a>'
    const expected = '<img src="x.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should remove empty dead anchors entirely', async () => {
    const value = '<p>before<a href="#"></a>after</p>'
    const expected = '<p>beforeafter</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should unwrap the dead anchor and keep the live one in the same paragraph', async () => {
    const value = '<p>before <a href="#">dead</a> after <a href="https://example.com">live</a></p>'
    const expected = '<p>before dead after <a href="https://example.com">live</a></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should handle multiple dead anchors in one document', async () => {
    const value = '<p><a href="#">a</a> <a href="javascript:x">b</a> <a href="">c</a></p>'
    const expected = '<p>a b c</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should not affect anchors with hash followed by query/path', async () => {
    const value = '<a href="#!/path">spa link</a>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with id even when href is dead', async () => {
    // The anchor is a fragment target referenced elsewhere: unwrapping it
    // would break all in-page navigation pointing at #section1.
    const value = html`
      <a id="section1" href="#"></a>
      <p>body</p>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should preserve anchor with name attribute even when href is dead', async () => {
    const value = '<a name="footnote1" href="javascript:void(0)">F1</a>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep an anchor with an id when its href is alive', async () => {
    const value = '<a id="x" href="https://example.com">live</a>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should unwrap a javascript: href behind a non-breaking space', async () => {
    const value = '<p><a href="&nbsp;javascript:void(0)">action</a></p>'
    const expected = '<p>action</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should be idempotent', async () => {
    const value = '<p><a href="">click me</a></p>'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })

  it('should unwrap a long run of unclosed dead anchors', async () => {
    const value = `<p>${'<a href="">word '.repeat(50_000)}</p>`

    expect(await transform(value)).not.toContain('<a')
  })
})

describeForEachParser('stripDeadAnchors in the pipeline', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, { parseHtmlFn: parseHtml })
  }

  it('should unwrap a javascript: link before neutralizeUnsafeUrls rewrites its href', async () => {
    const value = '<p><a href="javascript:void(0)">Read more</a></p>'
    const expected = '<p>Read more</p>'

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should link an anchor with a dead href to the url it shows', async () => {
    const value = '<p>See <a href="">https://example.com/x</a>.</p>'
    const expected = html`
      <p>See <a href="https://example.com/x">https://example.com/x</a>.</p>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should link the whole url when a tag splits it', async () => {
    const value = '<p><a href="">https://example.com/<b>a</b></a></p>'
    const expected = '<p><a href="https://example.com/a">https://example.com/<b>a</b></a></p>'

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should not link a url shortened with three dots', async () => {
    const value = '<p><a href="#">https://example.com/news/.../a-long-title...</a></p>'
    const expected = '<p>https://example.com/news/.../a-long-title...</p>'

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should not link a url shortened with an ellipsis', async () => {
    const value = '<p><a href="#">https://example.com/a-long…title</a></p>'
    const expected = '<p>https://example.com/a-long…title</p>'

    expect(await convert(value)).toEqualHtml(expected)
  })
})
