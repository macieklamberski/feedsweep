import { expect, it } from 'bun:test'
import { describeForEachParser, emojiConverters, html } from '../utils/tests.js'

describeForEachParser('moodleEmojiResolver', (parseHtml) => {
  const { transform } = emojiConverters(parseHtml)

  it('should mark an emoticon with the emoticon class', async () => {
    const value = html`
      <p>
        <img
          class="icon emoticon"
          alt="smile"
          src="https://moodle.example.com/theme/image.php/boost/core/1783412454/s/smiley"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          class="icon emoticon"
          alt="smile"
          src="https://moodle.example.com/theme/image.php/boost/core/1783412454/s/smiley"
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should mark an emoticon without a class behind a doubled slash', async () => {
    const value = html`
      <p>
        <img
          alt="smile"
          src="https://moodle.example.com/theme/image.php/ou/core/1378190311//s/smiley"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          alt="smile"
          src="https://moodle.example.com/theme/image.php/ou/core/1378190311//s/smiley"
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep an emoticon whose alt is an emoji as a marked picture', async () => {
    const value = html`
      <p>
        <img
          alt="😉"
          src="https://moodle.example.com/theme/image.php/boost/core/1783412454/s/wink"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          data-emoji=""
          alt="😉"
          src="https://moodle.example.com/theme/image.php/boost/core/1783412454/s/wink"
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep an emoticon whose alt is its code as a marked picture', async () => {
    const value = html`
      <p>
        <img
          alt=":-)"
          src="https://moodle.example.com/theme/image.php/boost/core/1783412454/s/smiley"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          data-emoji=""
          alt=":-)"
          src="https://moodle.example.com/theme/image.php/boost/core/1783412454/s/smiley"
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  const legacyPathCases: Array<string> = ['/pix/s/smiley.gif', '/theme/autumn/pix/s/wink.gif']

  it.each(legacyPathCases)('should mark an emoticon linked as a plain file at %s', async (path) => {
    const value = `<p><img alt="" src="https://moodle.example.com${path}"></p>`
    const expected = `<p><img alt="" src="https://moodle.example.com${path}" data-emoji=""></p>`

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave a plain-file icon outside the emoticon folder untouched', async () => {
    const value = '<p><img alt="" src="https://moodle.example.com/pix/i/edit.gif"></p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave an icon outside the emoticon folder untouched', async () => {
    const value = html`
      <p>
        <img
          alt="edit"
          src="https://moodle.example.com/theme/image.php/boost/core/1783412454/i/edit"
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(value)
  })
})
