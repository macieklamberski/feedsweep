import { expect, it } from 'bun:test'
import { describeForEachParser, emojiConverters, html } from '../utils/tests.js'

describeForEachParser('gmailEmojiResolver', (parseHtml) => {
  const { transform } = emojiConverters(parseHtml)

  it('should replace an emoji with an empty alt by its goomoji attribute', async () => {
    const value = html`
      <p>Cheers
        <img
          src="//ssl.gstatic.com/mail/emoji/v7/png48/emoji_u1f37a.png"
          alt=""
          goomoji="1f37a"
          data-goomoji="1f37a"
        >
      </p>
    `
    const expected = '<p>Cheers 🍺</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should decode the filename when the goomoji attribute is missing', async () => {
    const value = html`
      <p>
        <img src="//ssl.gstatic.com/mail/emoji/v7/png48/emoji_u1f601.png" alt="">
      </p>
    `
    const expected = '<p>😁</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should decode the filename with its prefix in capitals', async () => {
    const value = html`
      <p>
        <img src="//ssl.gstatic.com/mail/emoji/v7/png48/EMOJI_U1F601.png" alt="">
      </p>
    `
    const expected = '<p>😁</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should replace an image off another host by its goomoji attribute', async () => {
    const value = '<p><img src="https://example.com/proxy/e.png" alt="" goomoji="1f44d"></p>'
    const expected = '<p>👍</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should decode a YouTube chat emoji with an empty alt', async () => {
    const value = html`
      <p>
        <img
          src="https://www.youtube.com/s/gaming/emoji/7ff574f2/emoji_u1f9d8_200d_2640.png"
          class="yt-core-image yt-core-attributed-string__image-element"
          alt=""
        >
      </p>
    `
    const expected = '<p>🧘‍♀</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should mark a legacy emoji its Google id maps', async () => {
    const value = html`
      <p>
        <img
          src="https://mail.google.com/mail/e/1B6"
          data-goomoji="1B6"
          goomoji="1B6"
          alt="[?]"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          src="https://mail.google.com/mail/e/1B6"
          data-goomoji="1B6"
          goomoji="1B6"
          alt="[?]"
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  const legacySrcCases: Array<string> = [
    'https://mail.google.com/mail/e/B60',
    'https://mail.google.com/mail/e/ezweb_ne_jp/B61',
    'https://mail.google.com/mail/e/gtalk.1B2',
  ]

  it.each(legacySrcCases)('should mark the legacy emoji at %s', async (src) => {
    const value = `<p><img src="${src}"></p>`
    const expected = `<p><img src="${src}" data-emoji=""></p>`

    expect(await transform(value)).toEqualHtml(expected)
  })

  it.each(legacySrcCases)('should mark the legacy emoji with an emoji alt at %s', async (src) => {
    const value = `<p><img src="${src}" alt="😀"></p>`
    const expected = `<p><img src="${src}" alt="😀" data-emoji=""></p>`

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should mark a bare legacy Google id in goomoji despite an emoji alt', async () => {
    const value = html`
      <p>
        <img
          src="cid:330@goomoji.gmail"
          goomoji="330"
          alt="😃"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          src="cid:330@goomoji.gmail"
          goomoji="330"
          alt="😃"
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should replace a four-digit codepoint in goomoji off another host', async () => {
    const value = html`
      <p>
        <img
          src="https://example.com/assets/sunny-mood-6402.jpg"
          alt="A sunny mood"
          data-goomoji="2600"
          goomoji="2600"
        >
      </p>
    `
    const expected = '<p>☀️</p>'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should mark a legacy Google id in its U+FExxx form despite an emoji alt', async () => {
    const value = html`
      <p>
        <img
          src="https://mail.google.com/mail/e/fe4ea"
          goomoji="fe4ea"
          alt="😀"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          src="https://mail.google.com/mail/e/fe4ea"
          goomoji="fe4ea"
          alt="😀"
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should mark a legacy Google id in goomoji off another host', async () => {
    const value = html`
      <p>
        <img
          src="https://example.com/proxy/e.png"
          goomoji="softbank_ne_jp.B94"
        >
      </p>
    `
    const expected = html`
      <p>
        <img
          src="https://example.com/proxy/e.png"
          goomoji="softbank_ne_jp.B94"
          data-emoji=""
        >
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should mark a mapped legacy id beside one no Unicode character stands for', async () => {
    const value = html`
      <p>
        <img style="margin:0 .2ex;vertical-align:middle;" src="https://mail.google.com/mail/e/35C" alt="">
        <img style="margin:0 .2ex;vertical-align:middle;" src="https://mail.google.com/mail/e/814" alt="">
      </p>
    `
    const expected = html`
      <p>
        <img style="margin:0 .2ex;vertical-align:middle;" src="https://mail.google.com/mail/e/35C" alt="" data-emoji="">
        <img style="margin:0 .2ex;vertical-align:middle;" src="https://mail.google.com/mail/e/814" alt="" data-emoji="">
      </p>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave an attachment image from the same host untouched', async () => {
    const value = html`
      <p>
        <img src="https://mail.google.com/mail/u/0/?ui=2&amp;attid=0.1&amp;disp=emb" alt="">
      </p>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should replace a Google Chat emoji by its codepoint filename', async () => {
    const value =
      '<p><img src="https://ssl.gstatic.com/chat/emoji/6/emoji_u1f3b6.png" alt="" data-emo=""></p>'

    expect(await transform(value)).toEqualHtml('<p>🎶</p>')
  })
})
