import { describe, expect, it } from 'bun:test'
import type { EmbedResolverResult } from '../types.js'
import { describeForEachParser, html, resolverExtractor } from '../utils/tests.js'
import {
  cnnFlashEmbedResolver,
  cnnFlashResolveEmbed,
  cnnIframeEmbedResolver,
  cnnResolveEmbed,
  cnnScriptEmbedResolver,
} from './cnn.js'

describe('cnnResolveEmbed', () => {
  describe('happy paths', () => {
    it('should build the placeholder from the current player url', () => {
      const value =
        'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn&customer=cnn&edition=international&env=prod'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn',
        ratio: '16/9',
        date: '2018-07-09',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should claim a video whose suffix is written in capitals', () => {
      const value =
        'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick-nude-art-melbourne.CNN&customer=cnn&edition=international&env=prod'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'arts/2018/07/09/spencer-tunick-nude-art-melbourne.CNN',
        src: 'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick-nude-art-melbourne.CNN&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/arts/2018/07/09/spencer-tunick-nude-art-melbourne.CNN',
        ratio: '16/9',
        date: '2018-07-09',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should move the 2014 player onto the current one', () => {
      const value =
        'http://www.cnn.com/video/api/embed.html#/video/living/2014/01/11/ac-intv-fallon-neuroscientist-finds-psychopathy.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'living/2014/01/11/ac-intv-fallon-neuroscientist-finds-psychopathy.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=living/2014/01/11/ac-intv-fallon-neuroscientist-finds-psychopathy.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/living/2014/01/11/ac-intv-fallon-neuroscientist-finds-psychopathy.cnn',
        ratio: '16/9',
        date: '2014-01-11',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should move the 2008 player onto the current one', () => {
      const value =
        'http://edition.cnn.com/video/savp/evp/?loc=int&vid=/video/business/2008/04/22/tucker.nau.nola.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'business/2008/04/22/tucker.nau.nola.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=business/2008/04/22/tucker.nau.nola.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/business/2008/04/22/tucker.nau.nola.cnn',
        ratio: '16/9',
        date: '2008-04-22',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should build the placeholder for a video in a hyphenated section', () => {
      const value =
        'https://fave.api.cnn.io/v1/fav/?video=cnn-en-espanol/2018/02/16/caminata-espacial-en-la-eei.cnn&customer=cnn&edition=domestic&env=prod'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'cnn-en-espanol/2018/02/16/caminata-espacial-en-la-eei.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=cnn-en-espanol/2018/02/16/caminata-espacial-en-la-eei.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/cnn-en-espanol/2018/02/16/caminata-espacial-en-la-eei.cnn',
        ratio: '16/9',
        date: '2018-02-16',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should return undefined for the video page itself', () => {
      const value =
        'https://www.cnn.com/videos/us/2013/11/22/nr-rowlands-charles-manson-fiance-speaks.cnn'

      expect(cnnResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should return undefined for a player naming no video', () => {
      const value = 'https://fave.api.cnn.io/v1/fav/?customer=cnn&edition=domestic&env=prod'

      expect(cnnResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should return undefined for an id that is not a video path', () => {
      const value = 'https://fave.api.cnn.io/v1/fav/?video=19701&customer=cnn'

      expect(cnnResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should use a malformed section as written, even if the player answers an error', () => {
      const value =
        'https://fave.api.cnn.io/v1/fav/?video=../arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: '../arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=../arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/../arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn',
        ratio: '16/9',
        date: '2018-07-09',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should keep a slug holding a query separator inside its page path segment', () => {
      const value = 'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick%3Fx.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'arts/2018/07/09/spencer-tunick?x.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick?x.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/arts/2018/07/09/spencer-tunick%3Fx.cnn',
        ratio: '16/9',
        date: '2018-07-09',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should return undefined for an id followed by another query pair', () => {
      const value =
        'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn%26env%3Ddev'

      expect(cnnResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should use a malformed slug as written, even if the player answers an error', () => {
      const value =
        'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick%26env%3Ddev.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'arts/2018/07/09/spencer-tunick&env=dev.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=arts/2018/07/09/spencer-tunick%26env=dev.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/arts/2018/07/09/spencer-tunick&env=dev.cnn',
        ratio: '16/9',
        date: '2018-07-09',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })
  })

  describe('edge cases', () => {
    it('should state no date for a month outside the calendar', () => {
      const value = 'https://fave.api.cnn.io/v1/fav/?video=arts/2018/13/09/spencer-tunick.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'arts/2018/13/09/spencer-tunick.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=arts/2018/13/09/spencer-tunick.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/arts/2018/13/09/spencer-tunick.cnn',
        ratio: '16/9',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should date the video from the segments in front of the slug, not from an earlier year', () => {
      const value = 'https://fave.api.cnn.io/v1/fav/?video=specials/2016/2018/07/09/retro.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'specials/2016/2018/07/09/retro.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=specials/2016/2018/07/09/retro.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/specials/2016/2018/07/09/retro.cnn',
        ratio: '16/9',
        date: '2018-07-09',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should date the video from the segments in front of the slug, not from an earlier date', () => {
      const value = 'https://fave.api.cnn.io/v1/fav/?video=specials/2016/05/04/2018/07/09/retro.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'specials/2016/05/04/2018/07/09/retro.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=specials/2016/05/04/2018/07/09/retro.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/specials/2016/05/04/2018/07/09/retro.cnn',
        ratio: '16/9',
        date: '2018-07-09',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should date a video from the thirtieth of the month', () => {
      const value =
        'http://www.cnn.com/video/api/embed.html#/video/world/2009/07/30/ctw.perry.beruit.party.tour.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'world/2009/07/30/ctw.perry.beruit.party.tour.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=world/2009/07/30/ctw.perry.beruit.party.tour.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/world/2009/07/30/ctw.perry.beruit.party.tour.cnn',
        ratio: '16/9',
        date: '2009-07-30',
      }

      expect(cnnResolveEmbed(new URL(value))).toEqual(expected)
    })
  })
})

describe('cnnFlashResolveEmbed', () => {
  describe('happy paths', () => {
    it('should date a video from the thirty-first of the month', () => {
      const value =
        'http://i.cdn.turner.com/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf?context=embed_edition&videoId=bestoftv/2011/05/31/exp.nr.cell.phone.carcinogen.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'bestoftv/2011/05/31/exp.nr.cell.phone.carcinogen.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=bestoftv/2011/05/31/exp.nr.cell.phone.carcinogen.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/bestoftv/2011/05/31/exp.nr.cell.phone.carcinogen.cnn',
        ratio: '16/9',
        date: '2011-05-31',
      }

      expect(cnnFlashResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should read the video out of the swf query', () => {
      const value =
        'http://i.cdn.turner.com/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf?context=embed&videoId=politics/2011/02/27/rs.book.google.power.cnn'
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'politics/2011/02/27/rs.book.google.power.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=politics/2011/02/27/rs.book.google.power.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/politics/2011/02/27/rs.book.google.power.cnn',
        ratio: '16/9',
        date: '2011-02-27',
      }

      expect(cnnFlashResolveEmbed(new URL(value))).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should return undefined for another Turner property on the same CDN', () => {
      const value =
        'http://i.cdn.turner.com/v5cache/TBS/cvp/teamcoco_drupal_embed.swf?context=teamcoco_embed_offsite&videoId=19701'

      expect(cnnFlashResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should return undefined for a swf naming no video', () => {
      const value = 'http://i.cdn.turner.com/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf'

      expect(cnnFlashResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should return undefined for the player path under another segment', () => {
      const value =
        'http://i.cdn.turner.com/x/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf?context=embed&videoId=politics/2011/02/27/rs.book.google.power.cnn'

      expect(cnnFlashResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should return undefined for a path below the player swf', () => {
      const value =
        'http://i.cdn.turner.com/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf/extra?context=embed&videoId=politics/2011/02/27/rs.book.google.power.cnn'

      expect(cnnFlashResolveEmbed(new URL(value))).toBeUndefined()
    })
  })
})

describeForEachParser('cnnIframeEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, cnnIframeEmbedResolver)

  it('should state the platform size over the box the pasted player iframe states', async () => {
    const value = html`
      <iframe
        frameborder="0"
        height="234"
        src="https://fave.api.cnn.io/v1/fav/?video=us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn&amp;customer=cnn&amp;edition=domestic&amp;env=prod"
        width="416"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'cnn',
      id: 'us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn',
      src: 'https://fave.api.cnn.io/v1/fav/?video=us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn&customer=cnn&edition=domestic&env=prod',
      url: 'https://www.cnn.com/videos/us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn',
      ratio: '16/9',
      date: '2018-06-24',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should state the ratio for an iframe declaring no box', async () => {
    const value = html`
      <iframe
        src="https://fave.api.cnn.io/v1/fav/?video=us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn&amp;customer=cnn&amp;edition=domestic&amp;env=prod"
      ></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'cnn',
      id: 'us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn',
      src: 'https://fave.api.cnn.io/v1/fav/?video=us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn&customer=cnn&edition=domestic&env=prod',
      url: 'https://www.cnn.com/videos/us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn',
      ratio: '16/9',
      date: '2018-06-24',
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should ignore a foreign host carrying the same path', async () => {
    const value =
      '<iframe src="https://evil.test/v1/fav/?video=us/2018/06/24/finding-hope-suicide-special-report-full-show.cnn"></iframe>'

    expect(await extract(value)).toBeUndefined()
  })

  it('should ignore a lookalike host that starts with the player host', async () => {
    const value =
      '<iframe src="https://fave.api.cnn.io.evil.test/v1/fav/?video=arts/2018/07/09/spencer-tunick-nude-art-melbourne.cnn"></iframe>'

    expect(await extract(value)).toBeUndefined()
  })
})

describeForEachParser('cnnFlashEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, cnnFlashEmbedResolver)

  describe('happy paths', () => {
    it('should read the video out of the embed src', async () => {
      const value = html`
        <embed
          src="http://i.cdn.turner.com/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf?context=embed&videoId=politics/2011/02/27/rs.book.google.power.cnn"
          type="application/x-shockwave-flash"
          width="416"
          height="374"
        />
      `
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'politics/2011/02/27/rs.book.google.power.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=politics/2011/02/27/rs.book.google.power.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/politics/2011/02/27/rs.book.google.power.cnn',
        ratio: '16/9',
        date: '2011-02-27',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the video out of the flashvars when the swf query has none', async () => {
      const value = html`
        <embed
          src="http://i.cdn.turner.com/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf?context=embed"
          flashvars="videoId=us/2012/01/14/pkg-candiotti-gay-man-faces-deportation.cnn"
        />
      `
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'us/2012/01/14/pkg-candiotti-gay-man-faces-deportation.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=us/2012/01/14/pkg-candiotti-gay-man-faces-deportation.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/us/2012/01/14/pkg-candiotti-gay-man-faces-deportation.cnn',
        ratio: '16/9',
        date: '2012-01-14',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a foreign host carrying the same path', async () => {
      const value =
        '<embed src="https://evil.test/cnn/.element/apps/cvp/3.0/swf/cnn_416x234_embed.swf?videoId=politics/2011/02/27/rs.book.google.power.cnn" />'

      expect(await extract(value)).toBeUndefined()
    })
  })
})

describeForEachParser('cnnScriptEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, cnnScriptEmbedResolver)

  describe('happy paths', () => {
    it('should build the placeholder from the loader script', async () => {
      const value = html`
        <script
          src="http://i.cdn.turner.com/cnn/.element/js/2.0/video/evp/module.js?loc=dom&vid=/video/politics/2009/05/21/obama.guantanamo.cnn"
          type="text/javascript"
        ></script>
      `
      const expected: EmbedResolverResult = {
        provider: 'cnn',
        id: 'politics/2009/05/21/obama.guantanamo.cnn',
        src: 'https://fave.api.cnn.io/v1/fav/?video=politics/2009/05/21/obama.guantanamo.cnn&customer=cnn&edition=domestic&env=prod',
        url: 'https://www.cnn.com/videos/politics/2009/05/21/obama.guantanamo.cnn',
        ratio: '16/9',
        date: '2009-05-21',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a loader naming no video', async () => {
      const value =
        '<script src="http://i.cdn.turner.com/cnn/.element/js/2.0/video/evp/module.js?loc=dom"></script>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a foreign host carrying the same path', async () => {
      const value =
        '<script src="https://evil.test/cnn/.element/js/2.0/video/evp/module.js?vid=/video/politics/2009/05/21/obama.guantanamo.cnn&cdn.turner.com/cnn/.element/js/"></script>'

      expect(await extract(value)).toBeUndefined()
    })
  })
})

describeForEachParser('cnnIframeEmbedResolver carrier title', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, cnnIframeEmbedResolver)

  it('should read the name the carrier states', async () => {
    const value = html`
      <iframe src="https://fave.api.cnn.io/v1/fav/?video=politics/2020/11/07/biden-wins-election-vpx.cnn&customer=cnn&edition=domestic&env=prod" title="Biden wins the election"></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'cnn',
      id: 'politics/2020/11/07/biden-wins-election-vpx.cnn',
      src: 'https://fave.api.cnn.io/v1/fav/?video=politics/2020/11/07/biden-wins-election-vpx.cnn&customer=cnn&edition=domestic&env=prod',
      url: 'https://www.cnn.com/videos/politics/2020/11/07/biden-wins-election-vpx.cnn',
      ratio: '16/9',
      title: 'Biden wins the election',
      date: '2020-11-07',
    }

    expect(await extract(value)).toEqual(expected)
  })
})
