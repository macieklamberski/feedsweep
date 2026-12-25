import { describe, expect, it } from 'bun:test'
import { describeForEachParser, emojiConverters, html } from '../utils/tests.js'

describeForEachParser('telegramEmojiResolver', (parseHtml) => {
  const { transform, transformKeeping } = emojiConverters(parseHtml)

  describe('Telegram (tg-emoji element)', () => {
    it('should replace the element with the glyph it wraps', async () => {
      const value = '<p>Nice work <tg-emoji emoji-id="5368324170671202286">👍</tg-emoji> today</p>'
      const expected = '<p>Nice work 👍 today</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should replace several elements in one paragraph', async () => {
      const value = html`
        <p>
          <tg-emoji emoji-id="1">🔥</tg-emoji>
          <tg-emoji emoji-id="2">🎉</tg-emoji>
        </p>
      `
      const expected = '<p>🔥🎉</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should preserve position inside a link', async () => {
      const value = '<p><a href="/x">go <tg-emoji emoji-id="1">👍</tg-emoji></a></p>'
      const expected = '<p><a href="/x">go 👍</a></p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a multi-codepoint fallback intact', async () => {
      const value = '<p><tg-emoji emoji-id="1">👨‍👩‍👧</tg-emoji></p>'
      const expected = '<p>👨‍👩‍👧</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should mark the text of a fallback that is not an emoji', async () => {
      const value = '<p><tg-emoji emoji-id="1">[cat]</tg-emoji></p>'
      const expected = '<p><span data-emoji="">[cat]</span></p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should flatten a fallback wrapped in another element', async () => {
      const value = '<p><tg-emoji emoji-id="1"><span>👍</span></tg-emoji></p>'
      const expected = '<p>👍</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should leave an empty element untouched', async () => {
      const value = '<p>a <tg-emoji emoji-id="1"></tg-emoji> b</p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    // The facades this package rebuilds into real iframes are custom elements too, so the tag
    // list stays explicit and anything else hyphenated that wraps text is left alone.
    it('should leave other custom elements untouched', async () => {
      const value = html`
        <p>
          <lite-youtube videoid="dQw4w9WgXcQ"></lite-youtube>
          <my-widget>text</my-widget>
        </p>
      `

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    it('should be idempotent', async () => {
      const value = '<p>Hi <tg-emoji emoji-id="1">👍</tg-emoji></p>'
      const once = await transform(value)
      const twice = await transform(once)

      expect(twice).toEqualHtml(once)
    })
  })
})

describeForEachParser('telegramImageEmojiResolver', (parseHtml) => {
  const { transform } = emojiConverters(parseHtml)

  it('should decode the filename when Web A writes "?" as the alt', async () => {
    const value = '<p><img src="https://web.telegram.org/a/img-apple-64/1f600.png" alt="?"></p>'
    const expected = '<p>😀</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should decode a Web K keycap filename', async () => {
    const value = html`
      <p>
        <img src="https://web.telegram.org/k/assets/img/emoji/0023-20e3.png" alt="">
      </p>
    `
    const expected = '<p>#️⃣</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  describe('hosts', () => {
    const hostCases = [
      'web.telegram.org/a/img-apple-64/',
      'web.telegram.org/a/img-apple-160/',
      'web.telegram.org/k/assets/img/emoji/',
    ]

    it.each(hostCases)('should replace an emoji image from %s', async (host) => {
      const value = `<p>Hi <img src="https://${host}1f642.png" alt="🙂"></p>`
      const expected = '<p>Hi 🙂</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  it('should replace a Telegram Web Z emoji by its codepoint filename', async () => {
    const value = '<p><img src="https://web.telegram.org/z/img-apple-64/1f525.png" alt=""></p>'

    expect(await transform(value)).toEqualHtml('<p>🔥</p>')
  })
})

describeForEachParser('telegramElementEmojiResolver', (parseHtml) => {
  const { transform } = emojiConverters(parseHtml)

  it('should replace an i painted with a UTF-8 named file by its glyph', async () => {
    const value =
      '<p>Ok <i class="emoji" style="background-image:url(\'//telegram.org/img/emoji/40/F09F918D.png\')"></i></p>'

    expect(await transform(value)).toEqualHtml('<p>Ok 👍</p>')
  })

  it('should keep the painted file as a marked image when its name decodes to nothing', async () => {
    const value =
      '<p><i class="emoji" style="background-image:url(\'https://telegram.org/img/emoji/40/logo.png\')"></i></p>'
    const expected = '<p><img src="https://telegram.org/img/emoji/40/logo.png" data-emoji=""></p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the glyph a painted element already holds', async () => {
    const value =
      '<p><i class="emoji" style="background-image:url(\'//telegram.org/img/emoji/40/F09F918D.png\')">👍</i></p>'

    expect(await transform(value)).toEqualHtml('<p>👍</p>')
  })

  it('should leave a painted element holding prose untouched', async () => {
    const value =
      '<p><i class="emoji" style="background-image:url(\'//telegram.org/img/emoji/40/F09F918D.png\')">Hello</i></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave an element painted with another file untouched', async () => {
    const value =
      '<p><i style="background-image: url(https://example.com/a.png); --source: telegram.org/img/emoji/"></i></p>'

    expect(await transform(value)).toEqualHtml(value)
  })
})
