import { expect, it } from 'bun:test'
import { describeForEachParser, emojiConverters, html } from '../utils/tests.js'

describeForEachParser('fudforumEmojiResolver', (parseHtml) => {
  const { transform } = emojiConverters(parseHtml)

  it('should mark a stock smilie from the smiley_icons directory', async () => {
    const value = html`
      <p>
        <img
          src="http://example.com/forum/images/smiley_icons/icon_wink.gif"
          alt=""
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          src="http://example.com/forum/images/smiley_icons/icon_wink.gif"
          alt=""
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })
})
