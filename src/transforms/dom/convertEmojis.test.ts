import { describe, expect, it } from 'bun:test'
import type { EmojiResolver, TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, emojiConverters, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { convertEmojis } from './convertEmojis.js'

describeForEachParser('convertEmojis', (parseHtml) => {
  const { transform, transformKeeping } = emojiConverters(parseHtml)

  const transformWith = (value: string, emojiResolvers: Array<EmojiResolver>) => {
    return applyDomTransforms(parseHtml(value), [convertEmojis({ ...baseContext, emojiResolvers })])
  }

  const winkResolver: EmojiResolver = {
    kind: 'emoji',
    selector: 'img',
    extract: () => {
      return { glyph: '😉' }
    },
  }

  const smileResolver: EmojiResolver = {
    kind: 'emoji',
    selector: 'img',
    extract: () => {
      return { glyph: '🙂' }
    },
  }

  const passingResolver: EmojiResolver = {
    kind: 'emoji',
    selector: 'img',
    extract: () => {},
  }

  describe('the image of a painted emoji', () => {
    const value = '<p>Hi <span class="custom-emoji"></span></p>'
    const paintedResolver: EmojiResolver = {
      kind: 'emoji',
      selector: 'span.custom-emoji',
      extract: () => {
        return { image: '/custom/party.png?utm_source=feed' }
      },
    }
    const paintedContext: TransformContext = {
      ...baseContext,
      baseUrl: 'https://example.com/post',
      emojiResolvers: [paintedResolver],
    }

    it('should be resolved and cleaned with the provided cleanUrlFn', async () => {
      const context: TransformContext = {
        ...paintedContext,
        cleanUrlFn: (url) => url.split('?')[0],
      }
      const expected = '<p>Hi <img src="https://example.com/custom/party.png" data-emoji=""></p>'
      const document = parseHtml(value)

      expect(await applyDomTransforms(document, [convertEmojis(context)])).toEqualHtml(expected)
    })

    it('should leave the element when the cleanUrlFn answers with nothing', async () => {
      const context: TransformContext = { ...paintedContext, cleanUrlFn: () => '' }
      const document = parseHtml(value)

      expect(await applyDomTransforms(document, [convertEmojis(context)])).toEqualHtml(value)
    })
  })

  describe('precedence', () => {
    it('should let the first resolver with a result claim the image', async () => {
      const value = '<p><img src="/a.png"></p>'
      const expected = '<p>😉</p>'

      expect(await transformWith(value, [winkResolver, smileResolver])).toEqualHtml(expected)
    })

    it('should pass an image a resolver has no answer for to the next one', async () => {
      const value = '<p><img src="/a.png"></p>'
      const expected = '<p>🙂</p>'

      expect(await transformWith(value, [passingResolver, smileResolver])).toEqualHtml(expected)
    })

    it('should leave an image no resolver answers for untouched', async () => {
      const value = '<p><img src="/a.png"></p>'

      expect(await transformWith(value, [passingResolver])).toEqualHtml(value)
    })

    it('should leave the document untouched when no resolvers are registered', async () => {
      const value = '<p><img class="wp-smiley" alt="🙂"></p>'

      expect(await transformWith(value, [])).toEqualHtml(value)
    })

    // jsdom's selector engine refuses a selector over 2048 characters, which the registered
    // selectors pass once joined.
    it('should match an image when the joined selectors pass the engine limit', async () => {
      const longSelector = `img[alt="${'x'.repeat(1100)}"]`
      const resolvers: Array<EmojiResolver> = [
        { ...passingResolver, selector: longSelector },
        { ...winkResolver, selector: `${longSelector}, img` },
      ]
      const value = '<p><img src="/a.png"></p>'
      const expected = '<p>😉</p>'

      expect(await transformWith(value, resolvers)).toEqualHtml(expected)
    })

    it('should claim an element a selector matches only after an earlier replacement', async () => {
      const resolvers: Array<EmojiResolver> = [
        { ...winkResolver, selector: 'span' },
        { ...smileResolver, selector: 'img:first-child' },
      ]
      const value = '<p><span>;)</span><img src="/a.png"></p>'
      const expected = '<p>😉🙂</p>'

      expect(await transformWith(value, resolvers)).toEqualHtml(expected)
    })
  })

  describe('data-emoji marker', () => {
    // Custom sets have no glyph to become, so the marker is the only thing a reader can act on.
    const markedCases: Array<[string, string]> = [
      [
        '<img class="emojione" alt=":catjam:" src="https://files.mastodon.social/custom_emojis/images/000/224/097/d9c.gif">',
        '<img data-emoji="" class="emojione" alt=":catjam:" src="https://files.mastodon.social/custom_emojis/images/000/224/097/d9c.gif">',
      ], // Mastodon custom emoji
      [
        '<img alt="[微笑]" src="https://h5.sinaimg.cn/m/emoticon/icon/default/d_weixiao.png">',
        '<img data-emoji="" alt="[微笑]" src="https://h5.sinaimg.cn/m/emoticon/icon/default/d_weixiao.png">',
      ], // Weibo emoticon
      [
        '<img class="smilies" src="/images/smilies/x.gif" alt=":mrgreen:">',
        '<img data-emoji="" class="smilies" src="/images/smilies/x.gif" alt=":mrgreen:">',
      ], // phpBB smilie with no mapping
      [
        '<img data-emoticon="" src="/uploads/emoticons/yahoo.png" alt=":yahoo:">',
        '<img data-emoji="" data-emoticon="" src="/uploads/emoticons/yahoo.png" alt=":yahoo:">',
      ], // IPS emoticon with no mapping
      [
        '<img src="https://github.githubassets.com/images/icons/emoji/octocat.png" alt=":octocat:">',
        '<img data-emoji="" src="https://github.githubassets.com/images/icons/emoji/octocat.png" alt=":octocat:">',
      ], // GitHub custom emoji with no Unicode counterpart
      [
        '<img src="https://stat100.ameba.jp/blog/ucs/img/char/char3/004.png" alt="ウインク" width="24" height="24">',
        '<img data-emoji="" src="https://stat100.ameba.jp/blog/ucs/img/char/char3/004.png" alt="ウインク" width="24" height="24">',
      ], // Ameba built-in char image
      [
        '<img src="https://emoji.ameba.jp/img/user/sa/sayu74/118238.gif" alt="カナダ" border="0">',
        '<img data-emoji="" src="https://emoji.ameba.jp/img/user/sa/sayu74/118238.gif" alt="カナダ" border="0">',
      ], // Ameba author-uploaded emoji
    ]

    it.each(markedCases)('should mark %s', async (tag, marked) => {
      const value = `<p>${tag}</p>`
      const expected = `<p>${marked}</p>`

      expect(await transform(value)).toEqualHtml(expected)
    })

    // A smilie directory is matched loosely, so evidence that rests only on the path is not
    // enough to call something an emoji once it fails to resolve.
    const unmarkedCases: Array<string> = [
      '<img src="https://example.com/images/smilies/banner.png" alt="Banner">', // banner in a smilies folder
      '<img src="https://cdn.example.com/photo-1920.jpg" alt="A photograph">', // ordinary photograph
    ]

    it.each(unmarkedCases)('should not mark %s', async (tag) => {
      const value = `<p>${tag}</p>`

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not mark an image it converted', async () => {
      const value = '<p><img class="wp-smiley" alt="\u{1F642}"></p>'
      const expected = '<p>🙂</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    // Marking a glyph would style two identical emoji differently in one sentence, since an
    // author who typed theirs directly never had an image for us to mark.
    it('should leave a converted emoji indistinguishable from one the author typed', async () => {
      const value = html`
        <p>Nice 😉 work
          <img class="wp-smiley" src="https://s.w.org/images/core/emoji/14/72x72/1f609.png" alt="😉">
        </p>
      `
      const expected = '<p>Nice 😉 work 😉</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should be idempotent', async () => {
      const value = '<p><img class="smilies" src="/images/smilies/x.gif" alt=":mrgreen:"></p>'
      const once = await transform(value)
      const twice = await transform(once)

      expect(twice).toEqualHtml(once)
    })

    it('should be idempotent over fallback text it wrapped', async () => {
      const value = html`
        <p>
          <img
            src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
            data-shortname=":sk21_d1:"
          >
        </p>
      `
      const once = await transform(value)
      const twice = await transform(once)

      expect(twice).toEqualHtml(once)
    })
  })

  describe('image result', () => {
    const imageResolver: EmojiResolver = {
      kind: 'emoji',
      selector: 'gl-emoji',
      extract: (element) => {
        return {
          image: element.getAttribute('data-fallback-src') ?? '',
          alt: ':partyparrot:',
        }
      },
    }

    it('should replace the element with a marked image of the url', async () => {
      const value = '<p><gl-emoji data-fallback-src="https://example.com/p.gif"></gl-emoji></p>'
      const expected =
        '<p><img src="https://example.com/p.gif" alt=":partyparrot:" data-emoji=""></p>'

      expect(await transformWith(value, [imageResolver])).toEqualHtml(expected)
    })

    it('should resolve a relative url against the base url', async () => {
      const value = '<p><gl-emoji data-fallback-src="/uploads/p.gif"></gl-emoji></p>'
      const expected =
        '<p><img src="https://example.com/uploads/p.gif" alt=":partyparrot:" data-emoji=""></p>'
      const context = {
        ...baseContext,
        baseUrl: 'https://example.com/feed',
        emojiResolvers: [imageResolver],
      }

      expect(await applyDomTransforms(parseHtml(value), [convertEmojis(context)])).toEqualHtml(
        expected,
      )
    })

    it('should keep a relative url as written when there is no base url', async () => {
      const value = '<p><gl-emoji data-fallback-src="/uploads/p.gif"></gl-emoji></p>'
      const expected = '<p><img src="/uploads/p.gif" alt=":partyparrot:" data-emoji=""></p>'

      expect(await transformWith(value, [imageResolver])).toEqualHtml(expected)
    })
  })

  describe('alt-shape guard', () => {
    it('should preserve multi-codepoint alt (ZWJ sequence)', async () => {
      const value = '<p><img alt="👨‍👩‍👧" class="wp-smiley"></p>'
      const expected = '<p>👨‍👩‍👧</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should preserve skin-tone modifier alt', async () => {
      const value = '<p><img alt="👋🏽" class="wp-smiley"></p>'
      const expected = '<p>👋🏽</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should give a text-default emoji alt its emoji presentation', async () => {
      const value = '<p><img class="wp-smiley" alt="✔"></p>'
      const expected = '<p>✔️</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    // These are real alts from localized boards. The old guard accepted anything non-ASCII
    // without ASCII letters, so each was injected into the text in place of its image.
    const localizedWordCases: Array<string> = ['壞笑', 'улыбка', '笑顔', 'χαμόγελο']

    it.each(localizedWordCases)(
      'should leave image untouched when alt is the localized word %s',
      async (alt) => {
        const value = `<p><img src="emoji.png" alt="${alt}" class="wp-smiley"></p>`

        expect(await transformKeeping(value)).toEqualHtml(value)
      },
    )

    // A subdivision flag is a base flag plus tag characters spelling the region code, so the
    // guard has to accept a class of character that appears in nothing else.
    const subdivisionFlagCases: Array<string> = ['🏴󠁧󠁢󠁳󠁣󠁴󠁿', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '🏴󠁧󠁢󠁷󠁬󠁳󠁿']

    it.each(subdivisionFlagCases)(
      'should replace image when alt is the subdivision flag %s',
      async (flag) => {
        const value = `<p><img class="wp-smiley" src="/f.png" alt="${flag}"></p>`

        expect(await transform(value)).toEqualHtml(`<p>${flag}</p>`)
      },
    )

    it('should leave image untouched when alt is a lone digit without a keycap', async () => {
      const value = '<p><img src="emoji.png" alt="7" class="wp-smiley"></p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    it('should replace image when alt is several emoji separated by a space', async () => {
      const value = '<p><img src="emoji.png" alt="🙂 🎉" class="wp-smiley"></p>'
      const expected = '<p>🙂 🎉</p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should leave image untouched when alt has mixed text', async () => {
      const value = '<p><img class="emoji" alt="hello 🐱"></p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    it('should leave image untouched when alt is empty', async () => {
      const value = '<p><img src="emoji.png" alt="" class="wp-smiley"></p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    it('should leave image untouched when alt is ASCII-only', async () => {
      const value = '<p><img src="emoji.png" alt="x" class="wp-smiley"></p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    it('should never emit a "?" fallback alt as text', async () => {
      const value = '<p><img src="smilies/broken.png" alt="?" class="wp-smiley"></p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    it('should leave image untouched when alt attribute is missing', async () => {
      const value = '<p><img src="emoji.png" class="wp-smiley"></p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })

    it('should leave non-emoji images untouched', async () => {
      const value = '<p><img src="photo.jpg" alt="cat photo"></p>'

      expect(await transformKeeping(value)).toEqualHtml(value)
    })
  })

  describe('positional preservation', () => {
    it('should preserve position when emoji is nested inside an anchor', async () => {
      const value = '<p><a href="/x">click <img alt="🚀" class="wp-smiley"> here</a></p>'
      const expected = '<p><a href="/x">click 🚀 here</a></p>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should preserve position when emoji is nested inside strong', async () => {
      const value = '<p><strong>wow <img alt="🎉" class="wp-smiley"></strong></p>'
      const expected = '<p><strong>wow 🎉</strong></p>'

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('image proxies', () => {
    const transformMatching = (value: string, matchUrlFn: (url: string) => string) => {
      return applyDomTransforms(parseHtml(value), [convertEmojis({ ...baseContext, matchUrlFn })])
    }

    it('should keep an emoji behind a proxy as written when there is no matchUrlFn', async () => {
      const value = html`
        <p>
          <img
            class="yiv0680057325img"
            src="https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fstatic.xx.fbcdn.net%2Fimages%2Femoji.php%2Fv9%2Ft6c%2F1%2F16%2F2764.png&amp;t=1554239749"
            alt=""
          >
        </p>
      `

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should convert an emoji whose src matchUrlFn maps to an emoji url', async () => {
      const value = html`
        <p>
          <img
            class="yiv0680057325img"
            src="https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fstatic.xx.fbcdn.net%2Fimages%2Femoji.php%2Fv9%2Ft6c%2F1%2F16%2F2764.png&amp;t=1554239749"
            alt=""
          >
        </p>
      `
      const matchUrlFn = (url: string) => {
        return url ===
          'https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fstatic.xx.fbcdn.net%2Fimages%2Femoji.php%2Fv9%2Ft6c%2F1%2F16%2F2764.png&t=1554239749'
          ? 'https://static.xx.fbcdn.net/images/emoji.php/v9/t6c/1/16/2764.png'
          : url
      }
      const expected = '<p>❤️</p>'

      expect(await transformMatching(value, matchUrlFn)).toEqualHtml(expected)
    })

    it('should hand matchUrlFn the relative src of a proxied emoji resolved', async () => {
      const value = '<p><img src="/proxy/2764.png" alt=""></p>'
      const context: TransformContext = {
        ...baseContext,
        baseUrl: 'https://example.com/post',
        matchUrlFn: (url) => {
          return url === 'https://example.com/proxy/2764.png'
            ? 'https://static.xx.fbcdn.net/images/emoji.php/v9/t6c/1/16/2764.png'
            : url
        },
      }
      const expected = '<p>❤️</p>'
      const document = parseHtml(value)

      expect(await applyDomTransforms(document, [convertEmojis(context)])).toEqualHtml(expected)
    })

    it('should mark a kept picture and keep the src matchUrlFn maps as written', async () => {
      const value = html`
        <p>
          <img
            src="https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fexample.com%2Fsmiles%2Fstatic%2Fbiggrin.gif&amp;t=1603243412"
            alt=":biggrin:"
          >
        </p>
      `
      const matchUrlFn = (url: string) => {
        return url ===
          'https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fexample.com%2Fsmiles%2Fstatic%2Fbiggrin.gif&t=1603243412'
          ? 'https://example.com/smiles/static/biggrin.gif'
          : url
      }
      const expected = html`
        <p>
          <img
            src="https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fexample.com%2Fsmiles%2Fstatic%2Fbiggrin.gif&amp;t=1603243412"
            alt=":biggrin:"
            data-emoji=""
          >
        </p>
      `

      expect(await transformMatching(value, matchUrlFn)).toEqualHtml(expected)
    })

    it('should leave a photo whose src matchUrlFn maps untouched', async () => {
      const value = html`
        <p>
          <img
            src="https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fexample.com%2Fpng%2Fdetail%2F15-153766_thumbs-up-emoticon.png&amp;t=1651750169"
            alt="Thumbs Up Emoticon"
          >
        </p>
      `
      const matchUrlFn = (url: string) => {
        return url ===
          'https://ecp.yusercontent.com/mail?url=https%3A%2F%2Fexample.com%2Fpng%2Fdetail%2F15-153766_thumbs-up-emoticon.png&t=1651750169'
          ? 'https://example.com/png/detail/15-153766_thumbs-up-emoticon.png'
          : url
      }

      expect(await transformMatching(value, matchUrlFn)).toEqualHtml(value)
    })
  })

  it('should be idempotent', async () => {
    const value = html`
      <p>Hello
        <img
          src="https://s.w.org/images/core/emoji/17.0.2/72x72/1f609.png"
          alt="😉"
          class="wp-smiley"
        >
      </p>
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})
