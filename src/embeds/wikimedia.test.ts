import { describe, expect, it } from 'bun:test'
import { transformContent } from '../index.js'
import { describeForEachParser, html, resolverExtractor } from '../tests.js'
import type { EmbedResolverResult } from '../types.js'
import { composeFileTitle, wikimediaEmbedResolver } from './wikimedia.js'

describe('composeFileTitle', () => {
  it('should keep a percent sign that starts no escape', () => {
    const value = '100%_x.webm'
    const expected = '100% x'

    expect(composeFileTitle(value)).toBe(expected)
  })
})

describeForEachParser('wikimediaEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, wikimediaEmbedResolver)

  describe('happy paths', () => {
    it('should frame the player and mint a poster from the file name', async () => {
      const value = html`
        <iframe
          src="https://commons.wikimedia.org/wiki/File:Sidang_Tahunan.webm?embedplayer=yes"
          width="512"
          height="288"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Sidang_Tahunan.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Sidang_Tahunan.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Sidang_Tahunan.webm',
        thumbnail:
          'https://commons.wikimedia.org/wiki/Special:FilePath/Sidang_Tahunan.webm?width=960',
        ratio: '16/9',
        title: 'Sidang Tahunan',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the https player and poster for a protocol-relative carrier', async () => {
      const value = html`
        <iframe
          src="//commons.wikimedia.org/wiki/File:DesignThinking.ogv?embedplayer=yes"
          width="700"
          height="393"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'DesignThinking.ogv',
        src: 'https://commons.wikimedia.org/wiki/File:DesignThinking.ogv?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:DesignThinking.ogv',
        thumbnail:
          'https://commons.wikimedia.org/wiki/Special:FilePath/DesignThinking.ogv?width=960',
        ratio: '16/9',
        title: 'DesignThinking',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The player and the poster are served by whichever
    // wiki framed the file, Commons upload or not.
    it('should mint the player and the poster on the framing wiki', async () => {
      const value = html`
        <iframe
          src="https://de.wikipedia.org/wiki/Datei:Beispiel.webm?embedplayer=yes"
          width="640"
          height="360"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Beispiel.webm',
        src: 'https://de.wikipedia.org/wiki/File:Beispiel.webm?embedplayer=yes',
        url: 'https://de.wikipedia.org/wiki/File:Beispiel.webm',
        thumbnail: 'https://de.wikipedia.org/wiki/Special:FilePath/Beispiel.webm?width=960',
        ratio: '16/9',
        title: 'Beispiel',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should drop the port the carrier names from the player, its page and its poster', async () => {
      const value = html`
        <iframe
          src="https://de.wikipedia.org:8443/wiki/Datei:Beispiel.webm?embedplayer=yes"
          width="640"
          height="360"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Beispiel.webm',
        src: 'https://de.wikipedia.org/wiki/File:Beispiel.webm?embedplayer=yes',
        url: 'https://de.wikipedia.org/wiki/File:Beispiel.webm',
        thumbnail: 'https://de.wikipedia.org/wiki/Special:FilePath/Beispiel.webm?width=960',
        ratio: '16/9',
        title: 'Beispiel',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the https player and poster for an http carrier', async () => {
      const value = html`
        <iframe
          frameborder="0"
          height="300"
          src="http://commons.wikimedia.org/wiki/File:Wikipedians_speak_-_Konkani_Wikipedian_Frania_Pereira.webm?embedplayer=yes"
          width="534"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Wikipedians_speak_-_Konkani_Wikipedian_Frania_Pereira.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Wikipedians_speak_-_Konkani_Wikipedian_Frania_Pereira.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Wikipedians_speak_-_Konkani_Wikipedian_Frania_Pereira.webm',
        thumbnail:
          'https://commons.wikimedia.org/wiki/Special:FilePath/Wikipedians_speak_-_Konkani_Wikipedian_Frania_Pereira.webm?width=960',
        ratio: '16/9',
        title: 'Wikipedians speak - Konkani Wikipedian Frania Pereira',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the dialog spelling of the player parameter', async () => {
      const value = html`
        <iframe
          width="640"
          height="480"
          src="https://commons.wikimedia.org/wiki/File:NIH_robotic_exoskeleton.webm?embedplayer=true"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'NIH_robotic_exoskeleton.webm',
        src: 'https://commons.wikimedia.org/wiki/File:NIH_robotic_exoskeleton.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:NIH_robotic_exoskeleton.webm',
        thumbnail:
          'https://commons.wikimedia.org/wiki/Special:FilePath/NIH_robotic_exoskeleton.webm?width=960',
        ratio: '16/9',
        title: 'NIH robotic exoskeleton',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should drop the other parameters the carrier writes', async () => {
      const value =
        '<iframe src="https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes&amp;uselang=de&amp;utm_source=feed"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Example.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Example.webm',
        thumbnail: 'https://commons.wikimedia.org/wiki/Special:FilePath/Example.webm?width=960',
        ratio: '16/9',
        title: 'Example',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should skip the file page of an audio file', async () => {
      const value =
        '<iframe src="https://commons.wikimedia.org/wiki/File:Fennec_Singing.ogg?embedplayer=yes"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    // The `/w/index.php?title=` spelling carries no iframe traffic in the corpus, so the guard
    // refuses it and the generic placeholder keeps the url as the publisher wrote it.
    it('should skip a file page named by a title parameter', async () => {
      const value =
        '<iframe src="https://commons.wikimedia.org/w/index.php?title=File:Clip.webm"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should skip an ordinary wiki article', async () => {
      const value =
        '<iframe src="https://en.wikipedia.org/wiki/Correlation_does_not_imply_causation"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should skip a direct file on the upload host', async () => {
      const value =
        '<iframe src="https://upload.wikimedia.org/wikipedia/commons/e/e3/Ada.webm"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should skip a file page path on a url with no host', async () => {
      const value = '<iframe src="javascript:/wiki/File:Ada.webm"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    // Without it the address answers with the description page, 101 KB against the player's 7.
    it('should add the player parameter when the publisher omitted it', async () => {
      const value = html`
        <iframe
          src="https://commons.wikimedia.org/wiki/File:Example.webm"
          width="640"
          height="360"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Example.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Example.webm',
        thumbnail: 'https://commons.wikimedia.org/wiki/Special:FilePath/Example.webm?width=960',
        ratio: '16/9',
        title: 'Example',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a file page spelled with a percent-encoded colon', async () => {
      const value =
        '<iframe src="https://commons.wikimedia.org/wiki/File%3AExample.webm?embedplayer=yes"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Example.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Example.webm',
        thumbnail: 'https://commons.wikimedia.org/wiki/Special:FilePath/Example.webm?width=960',
        ratio: '16/9',
        title: 'Example',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // Commons spells one file `Odia_Mobile.webmhd.webm`, two extensions deep.
    it('should keep a letter outside ASCII in the id as written', async () => {
      const value =
        '<iframe src="https://commons.wikimedia.org/wiki/File:Köln_Dom.webm?embedplayer=yes"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Köln_Dom.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Köln_Dom.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Köln_Dom.webm',
        thumbnail: 'https://commons.wikimedia.org/wiki/Special:FilePath/Köln_Dom.webm?width=960',
        ratio: '16/9',
        title: 'Köln Dom',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep every extension in the id', async () => {
      const value = html`
        <iframe
          src="https://commons.wikimedia.org/wiki/File:Odia_Mobile.webmhd.webm?embedplayer=yes"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Odia_Mobile.webmhd.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Odia_Mobile.webmhd.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Odia_Mobile.webmhd.webm',
        thumbnail:
          'https://commons.wikimedia.org/wiki/Special:FilePath/Odia_Mobile.webmhd.webm?width=960',
        ratio: '16/9',
        title: 'Odia Mobile.webmhd',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should prefer the title the publisher wrote on the frame', async () => {
      const value = html`
        <iframe
          title="Publisher caption"
          src="https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'wikimedia',
        id: 'Example.webm',
        src: 'https://commons.wikimedia.org/wiki/File:Example.webm?embedplayer=yes',
        url: 'https://commons.wikimedia.org/wiki/File:Example.webm',
        thumbnail: 'https://commons.wikimedia.org/wiki/Special:FilePath/Example.webm?width=960',
        ratio: '16/9',
        title: 'Publisher caption',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

// The resolver's selector is a bare iframe, so it sees every enclosure probe, and Commons serves
// the files it frames from upload.wikimedia.org.
describeForEachParser('wikimedia through the pipeline', (parseHtml) => {
  const convert = (value: string, enclosures?: Array<{ url: string; type: string }>) => {
    return transformContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.com/post',
      enclosures,
    })
  }

  it('should leave a wikimedia video enclosure playable', async () => {
    const enclosures = [
      {
        url: 'https://upload.wikimedia.org/wikipedia/commons/a/a4/Sidang_Tahunan.webm',
        type: 'video/webm',
      },
    ]

    const expected = html`
      <video data-enclosure="" controls src="https://upload.wikimedia.org/wikipedia/commons/a/a4/Sidang_Tahunan.webm"></video>
      <p>Body</p>
    `

    expect(await convert('<p>Body</p>', enclosures)).toEqualHtml(expected)
  })
})
