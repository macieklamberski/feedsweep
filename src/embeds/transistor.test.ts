import { describe, expect, it } from 'bun:test'
import type { EmbedResolverResult } from '../types.js'
import { describeForEachParser, html, resolverExtractor } from '../utils/tests.js'
import {
  extractTransistorEmbed,
  transistorEmbedResolver,
  transistorResolveEmbed,
} from './transistor.js'

describe('extractTransistorEmbed', () => {
  it('should read an episode embed', () => {
    const value = 'https://share.transistor.fm/e/c3be87f9'
    const expected = {
      kind: 'e',
      id: 'c3be87f9',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should read an episode embed carrying display options', () => {
    const value = 'https://share.transistor.fm/e/c3be87f9/dark'
    const expected = {
      kind: 'e',
      id: 'c3be87f9',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  // Transistor has minted eight-character episode ids so far, and the length selects nothing.
  it('should read an episode id longer than the ones minted so far', () => {
    const value = 'https://share.transistor.fm/e/a1b2c3d4e5f6g7h8'
    const expected = {
      kind: 'e',
      id: 'a1b2c3d4e5f6g7h8',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should read an episode id shorter than the ones minted so far', () => {
    const value = 'https://share.transistor.fm/e/a1b2c'
    const expected = {
      kind: 'e',
      id: 'a1b2c',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  // The share page and the player take the same id, so the share url reads as the episode.
  it('should read an episode from its share page url', () => {
    const value = 'https://share.transistor.fm/s/668ca5be'
    const expected = {
      kind: 'e',
      id: '668ca5be',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  // Transistor writes an episode's transcript beside it as `/s/{id}/{token}.{ext}`. The share
  // url above uses the same id, so it is the control: the sidecar is refused and the episode
  // it sits beside still reads.
  const transcriptSidecarUrls: Array<string> = [
    'https://share.transistor.fm/s/668ca5be/8a7b6c5d.vtt',
    'https://share.transistor.fm/s/668ca5be/8a7b6c5d.srt',
    'https://share.transistor.fm/s/668ca5be/8a7b6c5d.txt',
    'https://share.transistor.fm/s/668ca5be/8a7b6c5d.json',
  ]

  it.each(transcriptSidecarUrls)(
    'should return undefined for the transcript sidecar %s',
    (value) => {
      expect(extractTransistorEmbed(new URL(value))).toBeUndefined()
    },
  )

  // Real Transistor examples. Dropping the mode segment would mint `/e/{slug}`, which asks for
  // an episode by a show's name and answers 404.
  it('should read a show latest player as its own subject', () => {
    const value = 'https://share.transistor.fm/e/megamaker/latest'
    const expected = {
      kind: 'latest',
      id: 'megamaker',
      mode: 'latest',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a show playlist player as its own subject', () => {
    const value = 'https://share.transistor.fm/e/megamaker/playlist'
    const expected = {
      kind: 'playlist',
      id: 'megamaker',
      mode: 'playlist',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  // A show slug is the publisher's own words, so it hyphenates where an episode id never does.
  it('should read a hyphenated show slug', () => {
    const value = 'https://share.transistor.fm/e/build-your-saas/latest'
    const expected = {
      kind: 'latest',
      id: 'build-your-saas',
      mode: 'latest',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a show slug led by a digit', () => {
    const value = 'https://share.transistor.fm/e/100-segundos-para-la-media-noche/playlist'
    const expected = {
      kind: 'playlist',
      id: '100-segundos-para-la-media-noche',
      mode: 'playlist',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a show slug carrying a digit past its start', () => {
    const value = 'https://share.transistor.fm/e/talk2bewell/latest'
    const expected = {
      kind: 'latest',
      id: 'talk2bewell',
      mode: 'latest',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a single-character show slug', () => {
    const value = 'https://share.transistor.fm/e/z/playlist'
    const expected = {
      kind: 'playlist',
      id: 'z',
      mode: 'playlist',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  // Transistor serves the episode audio on the player host, and the file-name check is what keeps
  // it from reading as an episode.
  const fileUrls: Array<string> = [
    'https://share.transistor.fm/e/668ca5be.mp3',
    'https://share.transistor.fm/s/668ca5be.mp3',
    'https://share.transistor.fm/e/build-your-saas.mp3/latest',
  ]

  it.each(fileUrls)('should return undefined for a file on the host at %s', (value) => {
    expect(extractTransistorEmbed(new URL(value))).toBeUndefined()
  })

  it('should use a malformed episode id as written, even if the player answers an error', () => {
    const value = 'https://share.transistor.fm/e/c3be87f9%2Fx'
    const expected = {
      kind: 'e',
      id: 'c3be87f9%2Fx',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should read a show mode in any case and keep it as the feed wrote it', () => {
    const value = 'https://share.transistor.fm/e/megamaker/Latest'
    const expected = {
      kind: 'latest',
      id: 'megamaker',
      mode: 'Latest',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should use a malformed show slug as written, even if the player answers an error', () => {
    const value = 'https://share.transistor.fm/e/build-your-saas%2Fx/latest'
    const expected = {
      kind: 'latest',
      id: 'build-your-saas%2Fx',
      mode: 'latest',
    } as const

    expect(extractTransistorEmbed(new URL(value))).toEqual(expected)
  })

  it('should return undefined for the player route with no id behind it', () => {
    const value = 'https://share.transistor.fm/e'

    expect(extractTransistorEmbed(new URL(value))).toBeUndefined()
  })

  it('should return undefined for a transistor url naming nothing', () => {
    const value = 'https://share.transistor.fm/pricing'

    expect(extractTransistorEmbed(new URL(value))).toBeUndefined()
  })
})

describe('transistorResolveEmbed', () => {
  // The player cannot be opened as a page, so the share page the same id addresses is what the
  // placeholder clicks through to.
  it('should mint the share page from a player url that names no page', () => {
    const value = 'https://share.transistor.fm/e/c3be87f9'
    const expected: EmbedResolverResult = {
      provider: 'transistor',
      id: 'episode/c3be87f9',
      src: 'https://share.transistor.fm/e/c3be87f9',
      url: 'https://share.transistor.fm/s/c3be87f9',
      height: 180,
    }

    expect(transistorResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should keep the start the player reads from the fragment', () => {
    const value = 'https://share.transistor.fm/e/9c9c187c#t=20m55s'
    const expected: EmbedResolverResult = {
      provider: 'transistor',
      id: 'episode/9c9c187c',
      src: 'https://share.transistor.fm/e/9c9c187c#t=20m55s',
      url: 'https://share.transistor.fm/s/9c9c187c',
      height: 180,
    }

    expect(transistorResolveEmbed(new URL(value))).toEqual(expected)
  })

  // 180 across 49 of 49 sampled corpus iframes, and their oEmbed agrees.
  it('should size an episode at the fixed height', () => {
    const value = 'https://share.transistor.fm/e/c3be87f9/dark'
    const expected: EmbedResolverResult = {
      provider: 'transistor',
      id: 'episode/c3be87f9',
      src: 'https://share.transistor.fm/e/c3be87f9',
      url: 'https://share.transistor.fm/s/c3be87f9',
      height: 180,
    }

    expect(transistorResolveEmbed(new URL(value))).toEqual(expected)
  })

  // The share page refuses framing, so the mint has to be the `/e/` player it fronts, which
  // takes the same id, and the share page stays as the url.
  it('should mint the episode player from a share page url', () => {
    const value = 'https://share.transistor.fm/s/668ca5be'
    const expected: EmbedResolverResult = {
      provider: 'transistor',
      id: 'episode/668ca5be',
      src: 'https://share.transistor.fm/e/668ca5be',
      url: 'https://share.transistor.fm/s/668ca5be',
      height: 180,
    }

    expect(transistorResolveEmbed(new URL(value))).toEqual(expected)
  })

  // A show mode states no url, because the embed slug names no page on the platform.
  it('should keep the mode segment a show player needs', () => {
    const value = 'https://share.transistor.fm/e/megamaker/latest'
    const expected: EmbedResolverResult = {
      provider: 'transistor',
      id: 'latest/megamaker',
      src: 'https://share.transistor.fm/e/megamaker/latest',
      height: 180,
    }

    expect(transistorResolveEmbed(new URL(value))).toEqual(expected)
  })

  // Transistor answers `/Latest` with 404, so the player shows broken as the feed wrote it.
  it('should write a show mode as the feed wrote it', () => {
    const value = 'https://share.transistor.fm/e/megamaker/Latest'
    const expected: EmbedResolverResult = {
      provider: 'transistor',
      id: 'latest/megamaker',
      src: 'https://share.transistor.fm/e/megamaker/Latest',
      height: 180,
    }

    expect(transistorResolveEmbed(new URL(value))).toEqual(expected)
  })

  // The whole show rather than one episode, so it takes the taller player.
  it('should size a show playlist player taller', () => {
    const value = 'https://share.transistor.fm/e/build-your-saas/playlist'
    const expected: EmbedResolverResult = {
      provider: 'transistor',
      id: 'playlist/build-your-saas',
      src: 'https://share.transistor.fm/e/build-your-saas/playlist',
      height: 390,
    }

    expect(transistorResolveEmbed(new URL(value))).toEqual(expected)
  })

  it('should return undefined for a transistor url naming no episode', () => {
    const value = 'https://share.transistor.fm/about'

    expect(transistorResolveEmbed(new URL(value))).toBeUndefined()
  })

  // `injectEnclosures` offers every enclosure to every url resolver, so a transcript listed as
  // one reached this and came back as the show player.
  it('should return undefined for a transcript listed as an enclosure', () => {
    const value = 'https://share.transistor.fm/s/668ca5be/8a7b6c5d.vtt'

    expect(transistorResolveEmbed(new URL(value))).toBeUndefined()
  })
})

describeForEachParser('transistorEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, transistorEmbedResolver)

  describe('happy paths', () => {
    it('should state the episode height for a carrier declaring none', async () => {
      const value = html`
        <iframe
          src="https://share.transistor.fm/e/c3be87f9"
          frameborder="no"
          scrolling="no"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'transistor',
        id: 'episode/c3be87f9',
        src: 'https://share.transistor.fm/e/c3be87f9',
        url: 'https://share.transistor.fm/s/c3be87f9',
        height: 180,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The publisher stretched the playlist player past the 390 the resolver measured, which is
    // not read.
    it('should state the platform size over the size the carrier declares', async () => {
      const value = html`
        <iframe
          src="https://share.transistor.fm/e/build-your-saas/playlist"
          width="600"
          height="440"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'transistor',
        id: 'playlist/build-your-saas',
        src: 'https://share.transistor.fm/e/build-your-saas/playlist',
        height: 390,
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a foreign host carrying the player path', async () => {
      const value = '<iframe src="https://evil.test/e/c3be87f9"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    // The route word is what the kind check reads, so a marketing path with a slug behind it
    // is the shape that would resolve if it stopped reading one.
    it('should ignore a transistor url naming no episode', async () => {
      const value = '<iframe src="https://transistor.fm/blog/analytics"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })
  })
})
