import { expect, it } from 'bun:test'
import { describeForEachParser, emojiConverters, html } from '../utils/tests.js'

describeForEachParser('easydiscussEmojiResolver', (parseHtml) => {
  const { transform } = emojiConverters(parseHtml)

  it('should mark an EasyDiscuss smilie by its bb-smiley class', async () => {
    const value = html`
      <p>
        <img
          alt=":)"
          class="bb-smiley"
          src="https://example.com/media/com_easydiscuss/images/markitup/emoticon-smile.png"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          alt=":)"
          class="bb-smiley"
          src="https://example.com/media/com_easydiscuss/images/markitup/emoticon-smile.png"
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })
})
