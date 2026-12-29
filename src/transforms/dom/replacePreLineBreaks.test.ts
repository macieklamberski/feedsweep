import { expect, it } from 'bun:test'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { replacePreLineBreaks } from './replacePreLineBreaks.js'

describeForEachParser('replacePreLineBreaks', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [replacePreLineBreaks(context)])
  }

  it('should replace br with newline inside pre', async () => {
    const value = '<pre>line 1<br>line 2</pre>'
    const expected = '<pre>line 1\nline 2</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should replace self-closing br', async () => {
    const value = '<pre>line 1<br/>line 2</pre>'
    const expected = '<pre>line 1\nline 2</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should replace br with space before slash', async () => {
    const value = '<pre>line 1<br />line 2</pre>'
    const expected = '<pre>line 1\nline 2</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should replace multiple br tags', async () => {
    const value = '<pre>a<br>b<br>c</pre>'
    const expected = '<pre>a\nb\nc</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should target code inside pre', async () => {
    const value = '<pre><code>a<br>b</code></pre>'
    const expected = '<pre><code>a\nb</code></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should put each div of a code block on its own line', async () => {
    const value = '<pre><code><div>const a = 1</div><div>&nbsp;&nbsp;return a</div></code></pre>'
    const expected = '<pre><code>const a = 1\n&nbsp;&nbsp;return a</code></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should put each paragraph of a code block on its own line', async () => {
    const value = '<pre><p>if (a) {</p><p>&nbsp; b()</p><p>}</p></pre>'
    const expected = '<pre>if (a) {\n&nbsp; b()\n}</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should break the line once between nested divs', async () => {
    const value =
      '<pre><div><div><span>a</span></div></div><div><div><span>b</span></div></div></pre>'
    const expected = '<pre><span>a</span>\n<span>b</span></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should break the line before text that follows a div', async () => {
    const value = '<pre><div>a</div>b</pre>'
    const expected = '<pre>a\nb</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the newline a div already ends or starts with', async () => {
    const value = '<pre><div>a\n</div><div>b</div>\n<div>c</div></pre>'
    const expected = '<pre>a\nb\nc</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep an empty line held by a no-break space', async () => {
    const value = '<pre><p>a</p><p>&nbsp;</p><p>b</p></pre>'
    const expected = '<pre>a\n&nbsp;\nb</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave the spaces between divs on the line they follow', async () => {
    const value = '<pre><div>a</div> <div>b</div></pre>'
    const expected = '<pre>a \nb</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the indentation of a line written in its own span', async () => {
    const value =
      '<pre><div><span>if</span></div><div><span>  </span><span>return</span></div></pre>'
    const expected = '<pre><span>if</span>\n<span>  </span><span>return</span></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the empty line of a br between two divs', async () => {
    const value = '<pre><div>a</div><br><div>b</div></pre>'
    const expected = '<pre>a\n\nb</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the empty line of a div that holds only a br', async () => {
    const value = '<pre><div>a</div><div><br></div><div>b</div></pre>'
    const expected = '<pre>a\n\nb</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should break the line before an element that follows a paragraph', async () => {
    const value = '<pre><p>config.js</p><code>const a</code></pre>'
    const expected = '<pre>config.js\n<code>const a</code></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should break the line before an image that starts it', async () => {
    const value = '<pre><div>a</div><div><img src="https://example.com/b.png">b</div></pre>'
    const expected = '<pre>a\n<img src="https://example.com/b.png">b</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the paragraphs that hold several lines each', async () => {
    const value = '<pre><p>add A<br>add B</p>\n<p>checkin</p></pre>'
    const expected = '<pre><p>add A\nadd B</p>\n<p>checkin</p></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave the lines of a list to the list', async () => {
    const value = '<pre>a<ol><li><div>b</div></li><li><div>c</div></li></ol></pre>'
    const expected = '<pre>a<ol><li><div>b</div></li><li><div>c</div></li></ol></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave the divs of a code block that holds an embed placeholder', async () => {
    const value = '<pre><div>a</div><div data-embed-provider="youtube"></div><div>b</div></pre>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep a line that holds only spaces', async () => {
    const value = '<pre><div>if x:</div><div>    </div><div>y()</div></pre>'
    const expected = '<pre>if x:\n    \ny()</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep a last line of only spaces in a div of two lines', async () => {
    const value = '<pre><div>if x:\n    </div><div>y()</div></pre>'
    const expected = '<pre>if x:\n    \ny()</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should break the line after a code element that ends with a div', async () => {
    const value = '<pre><code><div>a</div></code><p>b</p></pre>'
    const expected = '<pre><code>a</code>\nb</pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should break the line outside the code element that follows', async () => {
    const value = '<pre><p>config.js</p><code><div>const a</div></code></pre>'
    const expected = '<pre>config.js\n<code>const a</code></pre>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave the divs of a code block that holds a list', async () => {
    const value = '<pre><div>a\n  <ul><li>x</li></ul></div><div>b</div></pre>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave the divs of a code block inside another one', async () => {
    const value = '<pre>intro<pre><div>a</div><div>b</div></pre></pre>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should read a long run of spans in a code element', async () => {
    const value = `<pre><code>${'<span>a</span>'.repeat(40_000)}</code></pre>`

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should read a long run of divs in a code block', async () => {
    const value = `<pre>${'<div>a</div>'.repeat(5000)}</pre>`
    const result = await transform(value)

    expect(result.split('\n')).toHaveLength(5000)
  })

  it('should not affect br outside pre', async () => {
    const value = '<p>line 1<br>line 2</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not modify content without pre elements', async () => {
    const value = '<p>plain paragraph</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should handle empty input', async () => {
    expect(await transform('')).toEqualHtml('')
  })

  it('should not stack extra entity encoding inside xmp', async () => {
    // linkedom's parser/serializer already double-encodes entities inside
    // `<xmp>` once (a known parser quirk). The transform must not add a
    // second round-trip on top of that. The output should be byte-identical
    // to running an identity DOM transform on the same input.
    const value = '<pre><code><xmp>&lt;p&gt;Hi&lt;/p&gt;</xmp></code></pre>'
    const result = await transform(value)
    const baseline = await applyDomTransforms(parseHtml(value), [() => {}])

    expect(result).toEqualHtml(baseline)
  })

  it('should be idempotent', async () => {
    const value = '<pre>line 1<br>line 2</pre>'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})
