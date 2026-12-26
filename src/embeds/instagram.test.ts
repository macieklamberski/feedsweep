import { describe, expect, it } from 'bun:test'
import type { EmbedResolverResult } from '../types.js'
import { describeForEachParser, html, jsonAttrValue, resolverExtractor } from '../utils/tests.js'
import {
  instagramAmpEmbedResolver,
  instagramBlockquoteEmbedResolver,
  instagramIframeEmbedResolver,
  instagramResolveEmbed,
  instagramS9eEmbedResolver,
  instagramSubstackEmbedResolver,
  readInstagramHeight,
} from './instagram.js'

describeForEachParser('instagramBlockquoteEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, instagramBlockquoteEmbedResolver)

  describe('the current captioned blockquote', () => {
    it('should mint the captioned frame and name the account', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/CaUsPbUquKV/?utm_source=ig_embed&amp;utm_campaign=loading"
          data-instgrm-version="14"
          style=" background:#FFF; border:0; max-width:540px;"
        >
          <div style="padding:16px;">
            <a href="https://www.instagram.com/p/CaUsPbUquKV/?utm_source=ig_embed" target="_blank">
              <div style="height: 40px; width: 40px;"></div>
              <div>View this post on Instagram</div>
            </a>
            <p style="color:#c9c8cd;">
              <a href="https://www.instagram.com/p/CaUsPbUquKV/?utm_source=ig_embed" target="_blank">
                A post shared by Some User (@someuser)
              </a>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/captioned/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
        author: '@someuser',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The skeleton's own "View this post on Instagram" line is the only other text this shape
    // carries, and it is chrome rather than the post.
    it('should state no description when the quote carries no caption', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/CaUsPbUquKV/"
          data-instgrm-version="14"
        >
          <div>
            <a href="https://www.instagram.com/p/CaUsPbUquKV/">View this post on Instagram</a>
            <p>
              <a href="https://www.instagram.com/p/CaUsPbUquKV/">A post shared by X (@someuser)</a>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/captioned/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
        author: '@someuser',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a bare handle carrying a dot, an underscore and a digit', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/DLpmxRVou5K/?utm_source=ig_embed&amp;utm_campaign=loading"
          data-instgrm-version="14"
        >
          <div>
            <div>
              <a href="https://www.instagram.com/p/DLpmxRVou5K/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">View this post on Instagram</a>
            </div>
            <p>
              <a href="https://www.instagram.com/p/DLpmxRVou5K/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">A post shared by @2.a.m_._</a>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DLpmxRVou5K',
        src: 'https://www.instagram.com/p/DLpmxRVou5K/embed/captioned/',
        url: 'https://www.instagram.com/p/DLpmxRVou5K/',
        author: '@2.a.m_._',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a bare handle spelled with capitals', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/DLpmxRVou5K/?utm_source=ig_embed&amp;utm_campaign=loading"
          data-instgrm-version="14"
        >
          <div>
            <div>
              <a href="https://www.instagram.com/p/DLpmxRVou5K/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">View this post on Instagram</a>
            </div>
            <p>
              <a href="https://www.instagram.com/p/DLpmxRVou5K/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">A post shared by @Anthony.Albrecht</a>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DLpmxRVou5K',
        src: 'https://www.instagram.com/p/DLpmxRVou5K/embed/captioned/',
        url: 'https://www.instagram.com/p/DLpmxRVou5K/',
        author: '@Anthony.Albrecht',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // An autolinker on the publishing side turns the byline's handle into a link to another
    // network, nested inside the link to the post.
    it('should read past an account link that points at another host', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/B2MOadDFuUB/?utm_source=ig_embed&amp;utm_campaign=loading"
          data-instgrm-version="14"
        >
          <div>
            <a href="https://www.instagram.com/p/B2MOadDFuUB/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">
              <div>View this post on Instagram</div>
            </a>
            <p>
              <a href="https://www.instagram.com/p/B2MOadDFuUB/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">
                A post shared by MarceloGuaxinim (<a href="http://twitter.com/marceloguaxinim" target="_blank" rel="nofollow">@marceloguaxinim</a>)
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/B2MOadDFuUB',
        src: 'https://www.instagram.com/p/B2MOadDFuUB/embed/captioned/',
        url: 'https://www.instagram.com/p/B2MOadDFuUB/',
        author: '@marceloguaxinim',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the uncaptioned blockquote', () => {
    it('should mint the plain frame when the caption flag is absent', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/p/CaUsPbUquKV/"
          data-instgrm-version="14"
        ></blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a byline handle carrying a dot, a digit and an underscore', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/reel/DMMWPU6PCU8/?utm_source=ig_embed&amp;utm_campaign=loading"
          data-instgrm-version="14"
        >
          <div>
            <a href="https://www.instagram.com/reel/DMMWPU6PCU8/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">
              <div>View this post on Instagram</div>
            </a>
            <p>
              <a href="https://www.instagram.com/reel/DMMWPU6PCU8/?utm_source=ig_embed&amp;utm_campaign=loading" target="_blank">
                A post shared by Busana &#8211; SMKN 3 Kudus (@busana.smk3kudus_official)
              </a>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/DMMWPU6PCU8',
        src: 'https://www.instagram.com/reel/DMMWPU6PCU8/embed/',
        url: 'https://www.instagram.com/reel/DMMWPU6PCU8/',
        author: '@busana.smk3kudus_official',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a byline handle past thirty characters', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/reel/DMMWPU6PCU8/"
          data-instgrm-version="14"
        >
          <p>
            <a href="https://www.instagram.com/reel/DMMWPU6PCU8/" target="_blank">
              A post shared by Busana (@busana.smk3kudus_official_archive)
            </a>
          </p>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/DMMWPU6PCU8',
        src: 'https://www.instagram.com/reel/DMMWPU6PCU8/embed/',
        url: 'https://www.instagram.com/reel/DMMWPU6PCU8/',
        author: '@busana.smk3kudus_official_archive',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the reel permalink', () => {
    it('should keep the reel path in the id, the frame and the url', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/reel/DGPdABWz84n/?utm_source=ig_embed"
          data-instgrm-version="14"
        ></blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/DGPdABWz84n',
        src: 'https://www.instagram.com/reel/DGPdABWz84n/embed/',
        url: 'https://www.instagram.com/reel/DGPdABWz84n/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the plural reels spelling as the same path', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/reels/DGPdABWz84n/"
        ></blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/DGPdABWz84n',
        src: 'https://www.instagram.com/reel/DGPdABWz84n/embed/',
        url: 'https://www.instagram.com/reel/DGPdABWz84n/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the plural reels spelling in capitals as the same path', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/REELS/DGPdABWz84n/"
        ></blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/DGPdABWz84n',
        src: 'https://www.instagram.com/reel/DGPdABWz84n/embed/',
        url: 'https://www.instagram.com/reel/DGPdABWz84n/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // A sound page, not a post: the kind would read as a reel and the literal `audio` as the
    // shortcode. Instagram spells it under both the singular and the plural.
    const soundPageEmbedUrls: Array<string> = [
      'https://www.instagram.com/reels/audio/1234567890/',
      'https://www.instagram.com/reel/audio/1234567890/',
      'https://www.instagram.com/reels/audio',
    ]

    it.each(soundPageEmbedUrls)('should not read the sound page %s as a post', async (url) => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="${url}"
        ></blockquote>
      `

      expect(await extract(value)).toBeUndefined()
    })

    // The boundary keeps a real shortcode that merely begins with those letters.
    it('should still read a shortcode beginning with audio', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/reels/audioXYZ123/"
        ></blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/audioXYZ123',
        src: 'https://www.instagram.com/reel/audioXYZ123/embed/',
        url: 'https://www.instagram.com/reel/audioXYZ123/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the retired IGTV permalink', () => {
    it('should keep the tv path', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/tv/BgPrjlfHcoB/"
          data-instgrm-version="13"
        ></blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'tv/BgPrjlfHcoB',
        src: 'https://www.instagram.com/tv/BgPrjlfHcoB/embed/',
        url: 'https://www.instagram.com/tv/BgPrjlfHcoB/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the dated blockquote', () => {
    it('should lift the caption, the account and the timestamp', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/BgPrjlfHcoB/"
          data-instgrm-version="8"
        >
          <div style="padding:8px;">
            <div style="background:#F8F8F8;">
              <div style="height:44px;"></div>
            </div>
            <p style="margin:8px 0 0 0;">
              <a href="https://www.instagram.com/p/BgPrjlfHcoB/" target="_blank">
                Bring some friends, a special one, or them all.
              </a>
            </p>
            <p style="color:#c9c8cd;">
              A post shared by
              <a href="https://www.instagram.com/jervoisakl/" target="_blank">Jervois Steak House</a>
              (@jervoisakl) on
              <time datetime="2018-03-22T01:45:03+00:00">Mar 21, 2018 at 6:45pm PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BgPrjlfHcoB',
        src: 'https://www.instagram.com/p/BgPrjlfHcoB/embed/captioned/',
        url: 'https://www.instagram.com/p/BgPrjlfHcoB/',
        description: 'Bring some friends, a special one, or them all.',
        author: '@jervoisakl',
        date: '2018-03-22T01:45:03+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should leave the date unset when the time states none', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/p/BgPrjlfHcoB/"
        >
          <p>
            A post shared by <a href="https://www.instagram.com/jervoisakl/">Jervois</a>
            (@jervoisakl) on <time>Mar 21, 2018</time>
          </p>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BgPrjlfHcoB',
        src: 'https://www.instagram.com/p/BgPrjlfHcoB/embed/',
        url: 'https://www.instagram.com/p/BgPrjlfHcoB/',
        author: '@jervoisakl',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should find the byline by its account link when it carries no time', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/p/BgPrjlfHcoB/"
        >
          <p>
            <a href="https://www.instagram.com/p/BgPrjlfHcoB/">Bring some friends, a special one, or them all.</a>
          </p>
          <p>
            A post shared by <a href="https://www.instagram.com/jervoisakl/">Jervois Steak House</a>
            (@jervoisakl)
          </p>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BgPrjlfHcoB',
        src: 'https://www.instagram.com/p/BgPrjlfHcoB/embed/',
        url: 'https://www.instagram.com/p/BgPrjlfHcoB/',
        description: 'Bring some friends, a special one, or them all.',
        author: '@jervoisakl',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // An account with no display name is written as a link holding the handle and nothing else.
    it('should read the account out of the byline link when the text names no handle', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/BgRph3VDrW0/"
          data-instgrm-version="8"
        >
          <div>
            <div>
              <div></div>
            </div>
            <p>
              <a href="https://www.instagram.com/p/BgRph3VDrW0/" target="_blank">
                ?Alatw combo Latw? #iamafreestyler @iamafreestyler #ballerzdistrict @ballersdistrict #fsrepostfr #freestylefootball #fslife
              </a>
            </p>
            <p>
              A post shared by @<a href="https://www.instagram.com/lucie.__fs/" target="_blank"> lucie.__fs</a>
              on <time datetime="2018-03-13T19:56:44+00:00">Mar 13, 2018 at 12:56pm PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BgRph3VDrW0',
        src: 'https://www.instagram.com/p/BgRph3VDrW0/embed/captioned/',
        url: 'https://www.instagram.com/p/BgRph3VDrW0/',
        description:
          '?Alatw combo Latw? #iamafreestyler @iamafreestyler #ballerzdistrict @ballersdistrict #fsrepostfr #freestylefootball #fslife',
        author: '@lucie.__fs',
        date: '2018-03-13T19:56:44+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a byline link handle past thirty characters', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://www.instagram.com/p/BgRph3VDrW0/"
          data-instgrm-version="8"
        >
          <p>
            A post shared by @<a href="https://www.instagram.com/lucie.__fs_freestyle_archive_2018/" target="_blank"> lucie.__fs_freestyle_archive_2018</a>
            on <time datetime="2018-03-13T19:56:44+00:00">Mar 13, 2018 at 12:56pm PDT</time>
          </p>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BgRph3VDrW0',
        src: 'https://www.instagram.com/p/BgRph3VDrW0/embed/',
        url: 'https://www.instagram.com/p/BgRph3VDrW0/',
        author: '@lucie.__fs_freestyle_archive_2018',
        date: '2018-03-13T19:56:44+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read an account link holding a digit', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-permalink="https://www.instagram.com/p/BkDwEjcHzS5/"
          data-instgrm-version="8"
        >
          <div>
            <div>
              <div></div>
            </div>
            <p>
              <a href="https://www.instagram.com/p/BkDwEjcHzS5/" target="_blank">순민아 자켓 한벌만 해줘 #구걸 . . #pittiuomo #pitti94 #pittiimmagine</a>
            </p>
            <p>
              A post shared by @<a href="https://www.instagram.com/59keem/" target="_blank"> 59keem</a>
              on <time datetime="2018-06-15T20:24:12+00:00">Jun 15, 2018 at 1:24pm PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BkDwEjcHzS5',
        src: 'https://www.instagram.com/p/BkDwEjcHzS5/embed/captioned/',
        url: 'https://www.instagram.com/p/BkDwEjcHzS5/',
        description: '순민아 자켓 한벌만 해줘 #구걸 . . #pittiuomo #pitti94 #pittiimmagine',
        author: '@59keem',
        date: '2018-06-15T20:24:12+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read an account link spelled with capitals', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-version="7"
        >
          <div>
            <div>
              <div></div>
            </div>
            <p>
              <a href="https://www.instagram.com/p/BXKQsxVgaJq/" target="_blank">
                Crowds are gathering for #bachtothebush #20 @natures_powerhouse_cooktown #paradise
              </a>
            </p>
            <p>
              A post shared by @<a href="https://www.instagram.com/Anthony.Albrecht/" target="_blank"> Anthony.Albrecht</a> on
              <time datetime="2017-07-30T06:16:38+00:00">Jul 29, 2017 at 11:16pm PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BXKQsxVgaJq',
        src: 'https://www.instagram.com/p/BXKQsxVgaJq/embed/captioned/',
        url: 'https://www.instagram.com/p/BXKQsxVgaJq/',
        description:
          'Crowds are gathering for #bachtothebush #20 @natures_powerhouse_cooktown #paradise',
        author: '@Anthony.Albrecht',
        date: '2017-07-30T06:16:38+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })
    it('should read the account out of the byline text when its link is gone', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-version="7"
        >
          <div>
            <div>
              <div></div>
            </div>
            <p>
              <a href="https://www.instagram.com/p/BXKQsxVgaJq/" target="_blank">
                Crowds are gathering for #bachtothebush #20 @natures_powerhouse_cooktown #paradise
              </a>
            </p>
            <p>
              A post shared by Anthony Albrecht (@anthony.albrecht) on
              <time datetime="2017-07-30T06:16:38+00:00">Jul 29, 2017 at 11:16pm PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BXKQsxVgaJq',
        src: 'https://www.instagram.com/p/BXKQsxVgaJq/embed/captioned/',
        url: 'https://www.instagram.com/p/BXKQsxVgaJq/',
        description:
          'Crowds are gathering for #bachtothebush #20 @natures_powerhouse_cooktown #paradise',
        author: '@anthony.albrecht',
        date: '2017-07-30T06:16:38+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a byline handle carrying an underscore and a digit when its link is gone', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-version="7"
        >
          <div>
            <div></div>
            <p>
              <a href="https://www.instagram.com/p/BUFvSqCgvLJ/" target="_blank">
                Not a bad day at the office today. Hugs and kisses by just a few legends.. aaaand my tour kids wished me happy mothers day. Awww. #tourlife #theycallmemom #paulrodgers #robertplant #brianjohnson
              </a>
            </p>
            <p>
              A post shared by Brooke McLean (@bmclean_11) on
              <time datetime="2017-05-14T22:33:34+00:00">May 14, 2017 at 3:33pm PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BUFvSqCgvLJ',
        src: 'https://www.instagram.com/p/BUFvSqCgvLJ/embed/captioned/',
        url: 'https://www.instagram.com/p/BUFvSqCgvLJ/',
        description:
          'Not a bad day at the office today. Hugs and kisses by just a few legends.. aaaand my tour kids wished me happy mothers day. Awww. #tourlife #theycallmemom #paulrodgers #robertplant #brianjohnson',
        author: '@bmclean_11',
        date: '2017-05-14T22:33:34+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a byline handle spelled with capitals', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-version="7"
        >
          <div>
            <div>
              <div></div>
            </div>
            <p>
              <a href="https://www.instagram.com/p/BXKQsxVgaJq/" target="_blank">
                Crowds are gathering for #bachtothebush #20 @natures_powerhouse_cooktown #paradise
              </a>
            </p>
            <p>
              A post shared by Anthony Albrecht (@Anthony.Albrecht) on
              <time datetime="2017-07-30T06:16:38+00:00">Jul 29, 2017 at 11:16pm PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BXKQsxVgaJq',
        src: 'https://www.instagram.com/p/BXKQsxVgaJq/embed/captioned/',
        url: 'https://www.instagram.com/p/BXKQsxVgaJq/',
        description:
          'Crowds are gathering for #bachtothebush #20 @natures_powerhouse_cooktown #paradise',
        author: '@Anthony.Albrecht',
        date: '2017-07-30T06:16:38+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the legacy blockquote without a permalink attribute', () => {
    it('should recover the post from the inner anchor', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned
          data-instgrm-version="7"
        >
          <div style="padding:8px;">
            <a href="https://www.instagram.com/p/BXCsBz8AnKt/" target="_blank">An old caption</a>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BXCsBz8AnKt',
        src: 'https://www.instagram.com/p/BXCsBz8AnKt/embed/captioned/',
        url: 'https://www.instagram.com/p/BXCsBz8AnKt/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // Deliberate: with no byline to place it against, a lone line of text is as likely to be the
    // widget's own chrome ("A post shared by @user", "Instagram post") as the post's caption.
    it('should state no description when nothing marks the byline', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-version="7"
        >
          <p>
            <a href="https://www.instagram.com/p/BXCsBz8AnKt/">An old caption</a>
          </p>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BXCsBz8AnKt',
        src: 'https://www.instagram.com/p/BXCsBz8AnKt/embed/',
        url: 'https://www.instagram.com/p/BXCsBz8AnKt/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  // The dialog writes the platform's name where the caption goes on a post that has none.
  it('should state no description when the caption names only the platform', async () => {
    const value = html`
      <blockquote
        class="instagram-media"
        data-instgrm-permalink="https://www.instagram.com/p/BgPrjlfHcoB/"
        data-instgrm-version="8"
      >
        <div>
          <p>
            <a href="https://www.instagram.com/p/BgPrjlfHcoB/" target="_blank">Instagram</a>
          </p>
          <p>
            A post shared by
            <a href="https://www.instagram.com/jervoisakl/" target="_blank">Jervois Steak House</a>
            (@jervoisakl) on
            <time datetime="2018-03-22T01:45:03+00:00">Mar 21, 2018 at 6:45pm PDT</time>
          </p>
        </div>
      </blockquote>
    `
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/BgPrjlfHcoB',
      src: 'https://www.instagram.com/p/BgPrjlfHcoB/embed/',
      url: 'https://www.instagram.com/p/BgPrjlfHcoB/',
      author: '@jervoisakl',
      date: '2018-03-22T01:45:03+00:00',
    }

    expect(await extract(value)).toEqual(expected)
  })

  describe('the sanitized blockquote', () => {
    it('should resolve when every data attribute has been stripped', async () => {
      const value = html`
        <blockquote class="instagram-media">
          <div>
            <a href="https://www.instagram.com/p/CaUsPbUquKV/?utm_source=ig_embed" target="_blank">
              <p>A post shared by @someuser</p>
            </a>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
        author: '@someuser',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the newsletter stub', () => {
    it('should resolve the anchor-only quote a newsletter platform leaves behind', async () => {
      const value = html`
        <blockquote
          align="center"
          class="instagram-media"
        >
          <a href="https://www.instagram.com/p/CaUsPbUquKV/?utm_medium=newsletter">
            <p dir="ltr" lang="en">Instagram post</p>
          </a>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the plugin-compounded class', () => {
    it('should match a quote a plugin gave extra classes', async () => {
      const value = html`
        <blockquote
          class="instagram-media sbi-embed publive-Instagram-block"
          contenteditable="false"
          data-instgrm-permalink="https://www.instagram.com/reel/DGPdABWz84n/"
          data-instgrm-version="14"
        ></blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/DGPdABWz84n',
        src: 'https://www.instagram.com/reel/DGPdABWz84n/embed/',
        url: 'https://www.instagram.com/reel/DGPdABWz84n/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the Gutenberg figure wrapper', () => {
    it('should resolve the quote inside the block wrapper', async () => {
      const value = html`
        <figure class="wp-block-embed is-type-rich is-provider-instagram wp-block-embed-instagram">
          <div class="wp-block-embed__wrapper">
            <blockquote
              class="instagram-media"
              data-instgrm-permalink="https://www.instagram.com/p/CaUsPbUquKV/"
              data-instgrm-version="14"
            ></blockquote>
          </div>
        </figure>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the Tumblr figure wrapper', () => {
    // The frame posts its height, and the figure's size is the carrier's, which shallow handling
    // does not read.
    it('should state no size over the size the wrapper states', async () => {
      const value = html`
        <figure
          class="tmblr-embed tmblr-full"
          data-provider="instagram"
          data-orig-width="540"
          data-orig-height="627"
          data-url="https%3A%2F%2Fwww.instagram.com%2Freel%2FDGPdABWz84n%2F"
        >
          <blockquote
            class="instagram-media"
            data-instgrm-permalink="https://www.instagram.com/reel/DGPdABWz84n/"
            data-instgrm-version="14"
          ></blockquote>
        </figure>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'reel/DGPdABWz84n',
        src: 'https://www.instagram.com/reel/DGPdABWz84n/embed/',
        url: 'https://www.instagram.com/reel/DGPdABWz84n/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should recover the post from the wrapper when the quote names none', async () => {
      const value = html`
        <figure
          class="tmblr-embed"
          data-provider="instagram"
          data-url="https%3A%2F%2Fwww.instagram.com%2Fp%2FCaUsPbUquKV%2F"
        >
          <blockquote class="instagram-media"></blockquote>
        </figure>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the url as written when its percent-encoding is malformed', async () => {
      const value = html`
        <figure
          class="tmblr-embed"
          data-provider="instagram"
          data-url="https://www.instagram.com/p/CaUsPbUquKV/?x=%ZZ"
        >
          <blockquote class="instagram-media"></blockquote>
        </figure>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  // A sanitizer that strips class attributes keeps data attributes, so the quote arrives naming
  // its post in the permalink and nothing else. 53 of the 11,951 feeds carrying the permalink
  // attribute have no `instagram-media` class anywhere (markup census, 12.7M feeds).
  describe('the class-stripped blockquote', () => {
    it('should mint the frame from the permalink alone', async () => {
      const value = html`
        <blockquote
          data-instgrm-permalink="https://www.instagram.com/p/CpiRiksOLDF/?utm_source=ig_embed&amp;utm_campaign=loading"
          data-instgrm-version="14"
          style="background: #FFF; border: 0; border-radius: 3px; margin: 1px; padding: 0;"
        >
          <div style="padding: 16px">
            <a href="https://www.instagram.com/p/CpiRiksOLDF/" target="_blank">
              <div>View this post on Instagram</div>
            </a>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CpiRiksOLDF',
        src: 'https://www.instagram.com/p/CpiRiksOLDF/embed/',
        url: 'https://www.instagram.com/p/CpiRiksOLDF/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should return undefined when nothing names a post', async () => {
      const value = html`
        <blockquote class="instagram-media">
          <p>Some text and no link at all.</p>
        </blockquote>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should return undefined for a post path on a lookalike host', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-permalink="https://instagram.com.evil.test/p/CaUsPbUquKV/"
        ></blockquote>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should return undefined for an instagram url naming no post', async () => {
      const value = html`
        <blockquote class="instagram-media">
          <a href="https://www.instagram.com/someuser/">Some User</a>
        </blockquote>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('the caption as the feed ships it, before the paragraph and emoji passes', () => {
    it('should read the caption and the byline from the divs the version 6 dialog writes', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned=""
          data-instgrm-version="6"
        >
          <div style="padding: 8px;">
            <div style="margin: 8px 0 0 0; padding: 0 4px;">
              <a
                href="https://www.instagram.com/p/AbCdEfGhIjK/"
                target="_blank"
                >A sunny day in the old town. 💙 #travel</a
              >
            </div>
            <div style="color: #c9c8cd; text-align: center;">
              Een foto die is geplaatst door Example Traveller (@exampletraveller) op
              <time datetime="2016-02-05T15:44:35+00:00">5 Feb 2016 om 7:44 PST</time>
            </div>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/AbCdEfGhIjK',
        src: 'https://www.instagram.com/p/AbCdEfGhIjK/embed/captioned/',
        url: 'https://www.instagram.com/p/AbCdEfGhIjK/',
        description: 'A sunny day in the old town. 💙 #travel',
        author: '@exampletraveller',
        date: '2016-02-05T15:44:35+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read an emoji image in the caption by its alt', async () => {
      const value = html`
        <blockquote
          class="instagram-media"
          data-instgrm-captioned=""
          data-instgrm-version="7"
        >
          <div style="padding: 8px;">
            <p style="margin: 8px 0 0 0; padding: 0 4px;">
              <a
                href="https://www.instagram.com/p/AbCdEfGhIjK/"
                target="_blank"
                >Check out my stories
                <img
                  src="https://example.com/emoji/72x72/2764.png"
                  alt="❤"
                  class="wp-smiley"
                  style="height: 1em; max-height: 1em;"
              /></a>
            </p>
            <p style="color: #c9c8cd; text-align: center;">
              Una publicación compartida de Example Player (@exampleplayer) el
              <time datetime="2017-09-13T13:39:15+00:00">13 de Sep de 2017 a la(s) 6:39 PDT</time>
            </p>
          </div>
        </blockquote>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/AbCdEfGhIjK',
        src: 'https://www.instagram.com/p/AbCdEfGhIjK/embed/captioned/',
        url: 'https://www.instagram.com/p/AbCdEfGhIjK/',
        description: 'Check out my stories ❤\ufe0f',
        author: '@exampleplayer',
        date: '2017-09-13T13:39:15+00:00',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describeForEachParser('instagramIframeEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, instagramIframeEmbedResolver)

  describe('the stored-after-render frame', () => {
    it('should rebuild the frame without the embedding page in its query', async () => {
      const value = html`
        <iframe
          class="instagram-media instagram-media-rendered"
          src="https://www.instagram.com/p/CaUsPbUquKV/embed/captioned/?cr=1&amp;wp=540&amp;rd=https%3A%2F%2Fexample.com"
          height="640"
          frameborder="0"
          scrolling="no"
          data-instgrm-payload-id="instagram-media-payload-0"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CaUsPbUquKV',
        src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/captioned/',
        url: 'https://www.instagram.com/p/CaUsPbUquKV/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should return undefined for another host carrying the post path', async () => {
      const value = '<iframe src="https://evil.test/p/CaUsPbUquKV/embed/"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })
  })
})

describeForEachParser('instagramS9eEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, instagramS9eEmbedResolver)

  describe('happy paths', () => {
    it('should read the shortcode out of the helper frame', async () => {
      const value = html`
        <iframe
          data-s9e-mediaembed="instagram"
          src="https://s9e.github.io/iframe/2/instagram.min.html#CdT-yWXBsI7#theme=auto"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CdT-yWXBsI7',
        src: 'https://www.instagram.com/p/CdT-yWXBsI7/embed/',
        url: 'https://www.instagram.com/p/CdT-yWXBsI7/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore the helper path on a foreign host', async () => {
      const value = html`
        <iframe
          data-s9e-mediaembed="instagram"
          src="https://evil.test/iframe/2/instagram.min.html#CdT-yWXBsI7"
        ></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    it('should keep a fragment holding slashes inside the shortcode segment', async () => {
      const value = html`
        <iframe
          data-s9e-mediaembed="instagram"
          src="https://s9e.github.io/iframe/2/instagram.min.html#x/../../reel/CdWN1jeOWr0"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/x%2F..%2F..%2Freel%2FCdWN1jeOWr0',
        src: 'https://www.instagram.com/p/x%2F..%2F..%2Freel%2FCdWN1jeOWr0/embed/',
        url: 'https://www.instagram.com/p/x%2F..%2F..%2Freel%2FCdWN1jeOWr0/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describe('instagramResolveEmbed', () => {
  it('should resolve the frame a generator pastes directly', () => {
    const value = 'https://www.instagram.com/p/CaUsPbUquKV/embed/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/CaUsPbUquKV',
      src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
      url: 'https://www.instagram.com/p/CaUsPbUquKV/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should keep a kind written in capitals as written', () => {
    const value = 'https://www.instagram.com/Reel/CdWN1jeOWr0/embed/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'Reel/CdWN1jeOWr0',
      src: 'https://www.instagram.com/Reel/CdWN1jeOWr0/embed/',
      url: 'https://www.instagram.com/Reel/CdWN1jeOWr0/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should keep the captioned form of the frame', () => {
    const value = 'https://www.instagram.com/reel/DGPdABWz84n/embed/captioned/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'reel/DGPdABWz84n',
      src: 'https://www.instagram.com/reel/DGPdABWz84n/embed/captioned/',
      url: 'https://www.instagram.com/reel/DGPdABWz84n/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should use a malformed shortcode as written, even if the player answers an error', () => {
    const value = 'https://www.instagram.com/p/abc.def/embed/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/abc.def',
      src: 'https://www.instagram.com/p/abc.def/embed/',
      url: 'https://www.instagram.com/p/abc.def/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should read the legacy short host', () => {
    const value = 'https://instagr.am/p/CaUsPbUquKV/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/CaUsPbUquKV',
      src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
      url: 'https://www.instagram.com/p/CaUsPbUquKV/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  // The app's share sheet writes the account in front of the post today. It names the poster
  // rather than the post, so the placeholder is the same one the bare path yields.
  it('should read a post addressed through its account', () => {
    const value = 'https://www.instagram.com/aseverofficial/p/CaUsPbUquKV/?utm_source=ig_embed'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/CaUsPbUquKV',
      src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
      url: 'https://www.instagram.com/p/CaUsPbUquKV/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a post whose account runs past thirty characters', () => {
    const value = 'https://www.instagram.com/documentary_film_archive_berlin_x/p/CaUsPbUquKV/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/CaUsPbUquKV',
      src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
      url: 'https://www.instagram.com/p/CaUsPbUquKV/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a reel addressed through its account', () => {
    const value = 'https://www.instagram.com/aseverofficial/reel/CaUsPbUquKV/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'reel/CaUsPbUquKV',
      src: 'https://www.instagram.com/reel/CaUsPbUquKV/embed/',
      url: 'https://www.instagram.com/reel/CaUsPbUquKV/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a post addressed through an account carrying a dot', () => {
    const value = 'https://www.instagram.com/gieos.room/p/DFnlw8jsKPG'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/DFnlw8jsKPG',
      src: 'https://www.instagram.com/p/DFnlw8jsKPG/embed/',
      url: 'https://www.instagram.com/p/DFnlw8jsKPG/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a post addressed through an account carrying a digit', () => {
    const value = 'https://www.instagram.com/thuyanj1/p/CaUsPbUquKV/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/CaUsPbUquKV',
      src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
      url: 'https://www.instagram.com/p/CaUsPbUquKV/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  // Instagram redirects an account spelled with capitals to its lowercase path.
  it('should read a post addressed through an account spelled with capitals', () => {
    const value = 'https://www.instagram.com/Anthony.Albrecht/p/BXKQsxVgaJq/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/BXKQsxVgaJq',
      src: 'https://www.instagram.com/p/BXKQsxVgaJq/embed/',
      url: 'https://www.instagram.com/p/BXKQsxVgaJq/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a shortcode carrying an underscore', () => {
    const value = 'https://www.instagram.com/p/C_YIsLIOOro/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/C_YIsLIOOro',
      src: 'https://www.instagram.com/p/C_YIsLIOOro/embed/',
      url: 'https://www.instagram.com/p/C_YIsLIOOro/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should return undefined for a post path nested two segments deep', () => {
    const value = 'https://www.instagram.com/x/y/p/CaUsPbUquKV/'

    expect(instagramResolveEmbed(new URL(value))).toBeUndefined()
  })

  it('should return undefined for an account page naming no post', () => {
    const value = 'https://www.instagram.com/makoto57gpr?igsh=MWVhNHdjZXZvbDByZA=='

    expect(instagramResolveEmbed(new URL(value))).toBeUndefined()
  })

  // `audio` sits where a shortcode does but names the sound a reel used, not a post. Instagram
  // spells the route under both the singular and the plural, and either reads as a post without
  // the exclusion.
  const soundPageUrls: Array<string> = [
    'https://www.instagram.com/reels/audio/123456789/',
    'https://www.instagram.com/reel/audio/123456789/',
    'https://www.instagram.com/reels/audio',
  ]

  it.each(soundPageUrls)('should return undefined for the sound page %s', (value) => {
    expect(instagramResolveEmbed(new URL(value))).toBeUndefined()
  })

  // The exclusion is a whole segment, so a real shortcode merely beginning with those five
  // letters still resolves.
  it('should still read a shortcode beginning with audio', () => {
    const value = 'https://www.instagram.com/reels/audioXYZ123/'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'reel/audioXYZ123',
      src: 'https://www.instagram.com/reel/audioXYZ123/embed/',
      url: 'https://www.instagram.com/reel/audioXYZ123/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  // Instagram's own routes take the same shape as a handle, and the share route names a
  // different id space: reading its token as a shortcode would mint a frame that cannot load.
  const reservedRouteUrls: Array<string> = [
    'https://www.instagram.com/share/p/BAJ0RmC0Vq/',
    'https://www.instagram.com/share/reel/BAJ0RmC0Vq/',
    'https://www.instagram.com/stories/p/CaUsPbUquKV/',
    'https://www.instagram.com/challenge/p/BXKQsxVgaJq/',
    'https://www.instagram.com/developer/p/BXKQsxVgaJq/',
  ]

  it.each(reservedRouteUrls)('should return undefined for %s', (value) => {
    expect(instagramResolveEmbed(new URL(value))).toBeUndefined()
  })

  // Instagram redirects each of these to the post's own page, the same as an account prefix.
  const redirectingRouteUrls: Array<string> = [
    'https://www.instagram.com/about/p/BXKQsxVgaJq/',
    'https://www.instagram.com/accounts/p/BXKQsxVgaJq/',
    'https://www.instagram.com/api/p/BXKQsxVgaJq/',
    'https://www.instagram.com/direct/p/BXKQsxVgaJq/',
    'https://www.instagram.com/explore/p/BXKQsxVgaJq/',
    'https://www.instagram.com/legal/p/BXKQsxVgaJq/',
    'https://www.instagram.com/web/p/BXKQsxVgaJq/',
  ]

  it.each(redirectingRouteUrls)('should read the post behind the route in %s', (value) => {
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/BXKQsxVgaJq',
      src: 'https://www.instagram.com/p/BXKQsxVgaJq/embed/',
      url: 'https://www.instagram.com/p/BXKQsxVgaJq/',
    }

    expect(instagramResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should return undefined for a profile frame', () => {
    const value = 'https://www.instagram.com/someuser/embed/'

    expect(instagramResolveEmbed(new URL(value))).toBeUndefined()
  })
})

describeForEachParser('instagramAmpEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, instagramAmpEmbedResolver)

  it('should build the captioned frame from the shortcode', async () => {
    const value = html`
      <amp-instagram
        data-shortcode="CaUsPbUquKV"
        data-captioned
        layout="responsive"
        width="320"
        height="392"
      ></amp-instagram>
    `
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/CaUsPbUquKV',
      src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/captioned/',
      url: 'https://www.instagram.com/p/CaUsPbUquKV/',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should read the bare shortcode attribute the component also accepts', async () => {
    const value = html`
      <amp-instagram
        shortcode="CaUsPbUquKV"
        width="320"
        height="392"
      ></amp-instagram>
    `
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/CaUsPbUquKV',
      src: 'https://www.instagram.com/p/CaUsPbUquKV/embed/',
      url: 'https://www.instagram.com/p/CaUsPbUquKV/',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should keep a shortcode holding a slash inside one path segment', async () => {
    const value = '<amp-instagram data-shortcode="../evil"></amp-instagram>'
    const expected: EmbedResolverResult = {
      provider: 'instagram',
      id: 'p/..%2Fevil',
      src: 'https://www.instagram.com/p/..%2Fevil/embed/',
      url: 'https://www.instagram.com/p/..%2Fevil/',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should return undefined for an empty shortcode', async () => {
    const value = '<amp-instagram data-shortcode=""></amp-instagram>'

    expect(await extract(value)).toBeUndefined()
  })
})

describeForEachParser('instagramSubstackEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, instagramSubstackEmbedResolver)

  // Substack ships the wrapper childless, with the whole card as JSON in `data-attrs`, stored
  // in a double-quoted attribute with the inner quotes HTML-encoded, which is what survives a
  // parse and serialise roundtrip.
  const makeContainer = (attrs: Record<string, unknown> | string): string => {
    return html`
      <div
        class="instagram-embed-wrap"
        data-attrs="${jsonAttrValue(attrs)}"
        data-component-name="InstagramToDOM"
      ></div>
    `
  }

  describe('the current payload', () => {
    it('should drop a wrapped caption cut before its closing quote and keep the author and the rehosted images', async () => {
      const value = makeContainer({
        instagram_id: 'DZmgID9Eawg',
        title: 'BBC News on Instagram: "Pakistan\'s prime minister says a peace …',
        author_name: '@bbcnews',
        thumbnail_url:
          'https://substack-post-media.s3.amazonaws.com/public/images/__ss-rehost__IG-snapshot-DZmgID9Eawg.jpg',
        like_count: 6554,
        comment_count: 7697,
        profile_pic_url:
          'https://substack-post-media.s3.amazonaws.com/public/images/__ss-rehost__IG-profile-pic-DZmgID9Eawg.png',
        follower_count: null,
        timestamp: null,
        belowTheFold: true,
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DZmgID9Eawg',
        src: 'https://www.instagram.com/p/DZmgID9Eawg/embed/',
        url: 'https://www.instagram.com/p/DZmgID9Eawg/',
        thumbnail:
          'https://substack-post-media.s3.amazonaws.com/public/images/__ss-rehost__IG-snapshot-DZmgID9Eawg.jpg',
        author: '@bbcnews',
        avatar:
          'https://substack-post-media.s3.amazonaws.com/public/images/__ss-rehost__IG-profile-pic-DZmgID9Eawg.png',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the boilerplate-title payload', () => {
    // Deliberate: "A post shared by {author}" is the page title's fallback form, duplicating
    // `author_name`, so publishing it as the post's text would say nothing the byline does not.
    it('should drop the title and prefix the bare handle', async () => {
      const value = makeContainer({
        instagram_id: 'BsozzXrhcLu',
        title: 'A post shared by @zandercutt',
        author_name: 'zandercutt',
        thumbnail_url:
          'https://bucketeer-e05bbc84-baa3-437e-9518-adb32be77984.s3.amazonaws.com/public/images/__ss-rehost__IG-BsozzXrhcLu.jpg',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/BsozzXrhcLu',
        src: 'https://www.instagram.com/p/BsozzXrhcLu/embed/',
        url: 'https://www.instagram.com/p/BsozzXrhcLu/',
        thumbnail:
          'https://bucketeer-e05bbc84-baa3-437e-9518-adb32be77984.s3.amazonaws.com/public/images/__ss-rehost__IG-BsozzXrhcLu.jpg',
        author: '@zandercutt',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should drop a title that names the platform and nothing else', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Instagram',
        author_name: '',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should unwrap the whole caption the title quotes behind the poster', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Christine Mari on Instagram: "draw what u want #comics"',
        author_name: 'christinemariart',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
        description: 'draw what u want #comics',
        author: '@christinemariart',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should unwrap the same caption when the quotes are curly', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Orca The Sproodle on Instagram: \u201cLook, it\u2019s exhausting\u201d',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
        description: 'Look, it\u2019s exhausting',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should unwrap a caption that opens on a closing curly quote', async () => {
      const value = makeContainer({
        instagram_id: 'C2NRNCFor5Y',
        title: 'Consulting Humor on Instagram: \u201d@goodworkmb peace love #consulting\u201d',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/C2NRNCFor5Y',
        src: 'https://www.instagram.com/p/C2NRNCFor5Y/embed/',
        url: 'https://www.instagram.com/p/C2NRNCFor5Y/',
        description: '@goodworkmb peace love #consulting',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should drop a wrapped caption that closes on a different quote than it opened with', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Orca The Sproodle on Instagram: \u201cLook, it\u2019s exhausting"',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should drop a wrapped title holding only the quote marks', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Orca The Sproodle on Instagram: ""',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should unwrap a caption that runs over several lines', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Orca The Sproodle on Instagram: \u201cLook,\nit\u2019s exhausting\u201d',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
        description: 'Look,\nit\u2019s exhausting',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep a caption that opens on the word Instagram', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Instagram keeps changing the feed and I am tired',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
        description: 'Instagram keeps changing the feed and I am tired',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep a raw caption that quotes behind a colon', async () => {
      const value = makeContainer({
        instagram_id: 'DY11vsxO5c7',
        title: 'Recipe: "the best bread" from my kitchen',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/DY11vsxO5c7',
        src: 'https://www.instagram.com/p/DY11vsxO5c7/embed/',
        url: 'https://www.instagram.com/p/DY11vsxO5c7/',
        description: 'Recipe: "the best bread" from my kitchen',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the earliest payload', () => {
    // Deliberate: this era passed Instagram's own CDN url through un-rehosted. It is signed
    // and long expired, and a dead thumbnail is worse than none, so only the stamped copies
    // are kept.
    it('should keep the bare caption and the date but not the expiring thumbnail', async () => {
      const value = makeContainer({
        instagram_id: 'B-aCA0LhRiq',
        title: 'We can all use some flowers to make us smile. Spring in NYC.',
        author_name: 'thuyanj1',
        thumbnail_url:
          'https://scontent.cdninstagram.com/v/t51.2885-15/e35/s480x480/91252884_606008746674680_2338248453310937580_n.jpg?_nc_ht=scontent.cdninstagram.com&oh=fa18e95a423e5ad00f1c63d96aa7b516&oe=5FC16EAF',
        timestamp: '2020-03-31T17:40:31.000Z',
      })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/B-aCA0LhRiq',
        src: 'https://www.instagram.com/p/B-aCA0LhRiq/embed/',
        url: 'https://www.instagram.com/p/B-aCA0LhRiq/',
        description: 'We can all use some flowers to make us smile. Spring in NYC.',
        author: '@thuyanj1',
        date: '2020-03-31T17:40:31.000Z',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the class-stripped div', () => {
    it('should resolve through the component name when the class is gone', async () => {
      const value = html`
        <div
          data-attrs="${jsonAttrValue({ instagram_id: 'CdWN1jeOWr0' })}"
          data-component-name="InstagramToDOM"
        ></div>
      `
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/CdWN1jeOWr0',
        src: 'https://www.instagram.com/p/CdWN1jeOWr0/embed/',
        url: 'https://www.instagram.com/p/CdWN1jeOWr0/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should return undefined when data-attrs is absent', async () => {
      const value = '<div data-component-name="InstagramToDOM"></div>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should return undefined when data-attrs is malformed json', async () => {
      const value = makeContainer('not-json')

      expect(await extract(value)).toBeUndefined()
    })

    it('should return undefined when the payload names no post', async () => {
      const value = makeContainer({ author_name: 'someuser' })

      expect(await extract(value)).toBeUndefined()
    })

    it('should keep a shortcode holding a slash inside one path segment', async () => {
      const value = makeContainer({ instagram_id: '../evil' })
      const expected: EmbedResolverResult = {
        provider: 'instagram',
        id: 'p/..%2Fevil',
        src: 'https://www.instagram.com/p/..%2Fevil/embed/',
        url: 'https://www.instagram.com/p/..%2Fevil/',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describe('readInstagramHeight', () => {
  it('should read the height out of a measurement', () => {
    const value = {
      details: { height: 1003 },
      type: 'MEASURE',
    }

    expect(readInstagramHeight(value)).toBe(1003)
  })

  it('should read nothing out of the lifecycle messages', () => {
    const mounted = {
      details: { styles: [['boxShadow', 'none']] },
      type: 'MOUNTED',
    }

    expect(readInstagramHeight({ details: {}, type: 'LOADING' })).toBeUndefined()
    expect(readInstagramHeight(mounted)).toBeUndefined()
  })
})
