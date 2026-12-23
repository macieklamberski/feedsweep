import { describe, expect, it } from 'bun:test'
import { transformContent } from '../index.js'
import {
  baseContext,
  describeForEachParser,
  html,
  jsonAttrValue,
  resolverExtractor,
} from '../tests.js'
import { convertWidgets } from '../transforms/dom/convertWidgets.js'
import type { EmbedResolverResult } from '../types.js'
import { applyDomTransforms } from '../utils/transforms.js'
import { isSoundcloudStream, soundcloudEmbedResolver } from './soundcloud.js'

describe('isSoundcloudStream', () => {
  it('should answer true for a feed stream', () => {
    const value =
      'https://feeds.soundcloud.com/stream/829184995-arizona-capitol-times-the-breakdown-the-breakdown-a-sine-die-surprise.mp3'

    expect(isSoundcloudStream(value, baseContext)).toBe(true)
  })

  it('should answer false for the stream path on another host', () => {
    const value = 'https://evil.test/stream/829184995-a-sine-die-surprise.mp3'

    expect(isSoundcloudStream(value, baseContext)).toBe(false)
  })

  it('should answer false for a stream path behind a prefix', () => {
    const value = 'https://feeds.soundcloud.com/podcast/stream/829184995-a-sine-die-surprise.mp3'

    expect(isSoundcloudStream(value, baseContext)).toBe(false)
  })
})

describeForEachParser('soundcloudEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, soundcloudEmbedResolver)

  const transform = (value: string) => {
    return applyDomTransforms(parseHtml(value), [
      convertWidgets({
        ...baseContext,
        widgetResolvers: [soundcloudEmbedResolver],
      }),
    ])
  }

  describe('happy paths', () => {
    it('should read the author and canonical url from the share-snippet sibling', async () => {
      const value = html`
        <iframe width="100%" height="300" scrolling="no" frameborder="no" src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1597257306&color=%23ff5500"></iframe>
        <div style="font-size: 10px;">
          <a href="https://soundcloud.com/anjunadeep" title="Anjunadeep" target="_blank">Anjunadeep</a>
          ·
          <a href="https://soundcloud.com/anjunadeep/the-anjunadeep-edition-586" title="The Anjunadeep Edition 586" target="_blank">The Anjunadeep Edition 586</a>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/1597257306',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1597257306',
        url: 'https://soundcloud.com/anjunadeep/the-anjunadeep-edition-586',
        // The iframe states 300, which is not read.
        height: 166,
        title: 'The Anjunadeep Edition 586',
        author: 'Anjunadeep',
      }
      const result = await extract(value)

      expect(result).toEqual(expected)
    })

    it('should remove the consumed sibling so its links do not render twice', async () => {
      const value = html`
        <iframe height="300" src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1"></iframe>
        <div>
          <a href="https://soundcloud.com/artist">Artist</a> ·
          <a href="https://soundcloud.com/artist/track">Track title</a>
        </div>
      `
      const expected = html`
        <div
          data-embed-provider="soundcloud"
          data-embed-id="tracks/1"
          data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1"
          data-embed-url="https://soundcloud.com/artist/track"
          data-embed-height="166"
          data-embed-title="Track title"
          data-embed-author="Artist"
        ></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should read the title from the iframe title attribute', async () => {
      const value = html`
        <iframe
          title="Track by Artist"
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/292279199&visual=true"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/292279199',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/292279199',
        height: 166,
        title: 'Track by Artist',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  // The Flash player put the same `url=` reference on the legacy carriers, so the same
  // extraction reaches them once the selector stops naming the iframe player path. Its host is
  // gone, so the reference moves onto the widget rather than staying on a src that cannot load.
  describe('legacy Flash carriers', () => {
    it('should move the track reference onto the widget from an <embed> carrier', async () => {
      const value = html`
        <embed
          src="https://player.soundcloud.com/player.swf?url=http%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F34695066"
        >
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/34695066',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/34695066',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should move the track reference onto the widget from an <object> carrier', async () => {
      const value = html`
        <object
          data="https://player.soundcloud.com/player.swf?url=http%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F34695066"
        ></object>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/34695066',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/34695066',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the Flash snippet sibling, which names the track first', async () => {
      const value = html`
        <object
          width="100%"
          height="81"
          data="https://player.soundcloud.com/player.swf?url=http%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F68669052&amp;show_comments=true&amp;auto_play=false&amp;color=ff7700"
          type="application/x-shockwave-flash"
        ></object>
        <span><a href="http://soundcloud.com/rozie-3/13-bks-suicide">13-BKS-Suicide</a> by <a href="http://soundcloud.com/rozie-3">rozie</a></span>
      `
      const expected = html`
        <div
          data-embed-provider="soundcloud"
          data-embed-id="tracks/68669052"
          data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/68669052"
          data-embed-url="http://soundcloud.com/rozie-3/13-bks-suicide"
          data-embed-height="166"
          data-embed-title="13-BKS-Suicide"
          data-embed-author="rozie"
        ></div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should move a page url the swf names onto the widget and keep the page as the url', async () => {
      const value = html`
        <embed
          src="http://player.soundcloud.com/player.swf?url=http%3A%2F%2Fsoundcloud.com%2Ferwtenpeller%2Fwar-of-the-worlds"
        >
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'erwtenpeller/war-of-the-worlds',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/erwtenpeller/war-of-the-worlds',
        url: 'https://soundcloud.com/erwtenpeller/war-of-the-worlds',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should carry a private track across with the secret token the reference holds', async () => {
      const value = html`
        <embed
          src="https://player.soundcloud.com/player.swf?url=http%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F42888746%3Fsecret_token%3Ds-zV49D&secret_url=true"
        >
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/42888746',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/42888746&secret_token=s-zV49D',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The swf's own path is two words on a host that is not the site, so without a `url=` there
    // is nothing to move and nothing to name. Reading `player.swf` as a permalink minted
    // `soundcloud.com/player.swf` as somebody's page.
    it('should ignore a swf carrying no reference at all', async () => {
      const value = '<embed src="https://player.soundcloud.com/player.swf">'

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a carrier pointing somewhere else', async () => {
      const value = '<embed src="https://example.com/player.swf?url=whatever">'

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('the URN reference some feeds write instead of a bare id', () => {
    // The colons arrive percent-encoded twice over, since the reference is itself a query value.
    it('should read the id out of a percent-encoded URN', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/2262754046"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/2262754046',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/2262754046',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the id out of a plain URN', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/playlists/1953831"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'playlists/1953831',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/playlists/1953831',
        height: 450,
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the Substack card the wrapper carries', () => {
    it('should take the title, description, artwork, artist and track page', async () => {
      const trackCardAttrs = jsonAttrValue({
        url: 'https://api.soundcloud.com/tracks/2088634614',
        title: "It's Just Us by Kali Uchis",
        description: 'A single',
        thumbnail_url: 'https://i1.sndcdn.com/artworks-t500x500.jpg',
        author_name: 'Kali Uchis',
        author_url: 'https://soundcloud.com/kaliuchis',
        targetUrl: 'https://soundcloud.com/kaliuchis/its-just-us',
      })
      const value = html`
        <div class="soundcloud-wrap" data-attrs="${trackCardAttrs}" data-component-name="SoundcloudToDOM">
          <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/2088634614"></iframe>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/2088634614',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/2088634614',
        url: 'https://soundcloud.com/kaliuchis/its-just-us',
        thumbnail: 'https://i1.sndcdn.com/artworks-t500x500.jpg',
        height: 166,
        title: "It's Just Us by Kali Uchis",
        description: 'A single',
        author: 'Kali Uchis',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the iframe title when the payload carries none', async () => {
      const thumbnailOnlyCardAttrs = jsonAttrValue({
        thumbnail_url: 'https://i1.sndcdn.com/artworks-Xy2ab-t500x500.jpg',
      })
      const value = html`
        <div
          class="soundcloud-wrap"
          data-attrs="${thumbnailOnlyCardAttrs}"
          data-component-name="SoundcloudToDOM"
        >
          <iframe
            title="Real Track Name"
            src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/12345"
          ></iframe>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/12345',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/12345',
        thumbnail: 'https://i1.sndcdn.com/artworks-Xy2ab-t500x500.jpg',
        height: 166,
        title: 'Real Track Name',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the iframe title when the payload title is empty', async () => {
      const blankTitleCardAttrs = jsonAttrValue({
        title: '',
        thumbnail_url: 'https://i1.sndcdn.com/artworks-Xy2ab-t500x500.jpg',
      })
      const value = html`
        <div
          class="soundcloud-wrap"
          data-attrs="${blankTitleCardAttrs}"
          data-component-name="SoundcloudToDOM"
        >
          <iframe
            title="Real Track Name"
            src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/12345"
          ></iframe>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/12345',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/12345',
        thumbnail: 'https://i1.sndcdn.com/artworks-Xy2ab-t500x500.jpg',
        height: 166,
        title: 'Real Track Name',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should let the payload title override the one the iframe states', async () => {
      const titledCardAttrs = jsonAttrValue({
        title: 'Golden Hour (Extended Mix)',
      })
      const value = html`
        <div
          class="soundcloud-wrap"
          data-attrs="${titledCardAttrs}"
          data-component-name="SoundcloudToDOM"
        >
          <iframe
            title="Golden Hour by Nightdrift"
            src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/67890"
          ></iframe>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/67890',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/67890',
        height: 166,
        title: 'Golden Hour (Extended Mix)',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // Both fields are empty in a good share of the payloads, and an empty string is not a value.
    it('should state nothing for an empty description and target url', async () => {
      const untitledCardAttrs = jsonAttrValue({
        url: 'https://api.soundcloud.com/tracks/948032941',
        title: 'Youth Is A Fugitive',
        description: '',
        thumbnail_url: 'https://i1.sndcdn.com/artworks-j4ziiQ-t500x500.jpg',
        author_name: 'Fonograf Editions',
        targetUrl: '',
      })
      const value = html`
        <div class="soundcloud-wrap" data-attrs="${untitledCardAttrs}" data-component-name="SoundcloudToDOM">
          <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/948032941"></iframe>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/948032941',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/948032941',
        thumbnail: 'https://i1.sndcdn.com/artworks-j4ziiQ-t500x500.jpg',
        height: 166,
        title: 'Youth Is A Fugitive',
        author: 'Fonograf Editions',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  // SoundCloud hosts podcast audio at `feeds.soundcloud.com`, and a feed states that file as an
  // enclosure. It is the audio itself, so framing it shows nothing, but the file is named after
  // the track and the player is recoverable from it.
  describe('the podcast host, which serves the episode audio directly', () => {
    it('should build the player from the track the file is named after', async () => {
      const value = html`
        <iframe
          src="https://feeds.soundcloud.com/stream/2386923495-linear-digressions-ai.mp3"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/2386923495',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/2386923495',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // Without a track id there is no player to build, and the file plays on its own, so the
    // resolver leaves it to be a native audio element.
    it('should not claim an audio file that names no track', async () => {
      const value =
        '<iframe src="https://feeds.soundcloud.com/stream/nameless-episode.mp3"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    it('should not claim a stream file outside the stream directory', async () => {
      const value = html`
        <iframe
          src="https://feeds.soundcloud.com/podcast/stream/2386923495-linear-digressions-ai.mp3"
        ></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should not claim an audio file anywhere else on the host', async () => {
      const value = '<iframe src="https://soundcloud.com/downloads/session.mp3"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    // A permalink carries no dot, so any extension a browser can play names a file rather than a
    // handle. The two-segment ones would otherwise read as a track and mint a widget around audio.
    const playableMediaUrls: Array<string> = [
      'https://feeds.soundcloud.com/stream/nameless-episode.oga',
      'https://soundcloud.com/downloads/session.webm',
      'https://soundcloud.com/artist/preview.mov',
      'https://soundcloud.com/artist/clip.ogv',
    ]

    it.each(playableMediaUrls)(
      'should not claim a media file the browser can play itself (%s)',
      async (url) => {
        const value = `<iframe src="${url}"></iframe>`

        expect(await extract(value)).toBeUndefined()
      },
    )
  })

  // A permalink admits letters, digits, dashes and underscores and no dot, so a path ending in a
  // file extension names a file whatever the extension is. The playable ones are refused above
  // because a player would replace them; these are refused because there is no track behind them
  // to play, and a widget minted around one hides the picture and frames a page that is not there.
  describe('files that are not media but are still files', () => {
    const pictureAndDocumentUrls: Array<string> = [
      'https://soundcloud.com/artist/artwork.jpg',
      'https://soundcloud.com/artist/cover.png',
      'https://soundcloud.com/artist/sets/photos.webp',
      'https://soundcloud.com/press/kit.pdf',
      'https://soundcloud.com/artist/transcript.docx',
    ]

    it.each(pictureAndDocumentUrls)(
      'should not claim a picture or a document (%s)',
      async (url) => {
        const value = `<iframe src="${url}"></iframe>`

        expect(await extract(value)).toBeUndefined()
      },
    )
  })

  // soundcloud.com answers `x-frame-options: SAMEORIGIN`, so a carrier naming a page renders
  // nothing. The widget takes a page url in place of a reference, which is what repairs it.
  describe('a carrier naming a page rather than the player', () => {
    it('should build the widget around a track page', async () => {
      const value = '<iframe src="https://soundcloud.com/anjunadeep/edition-586"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'anjunadeep/edition-586',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/edition-586',
        url: 'https://soundcloud.com/anjunadeep/edition-586',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should size a set as a playlist', async () => {
      const value = '<iframe src="https://soundcloud.com/anjunadeep/sets/edition"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'anjunadeep/sets/edition',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/sets/edition',
        url: 'https://soundcloud.com/anjunadeep/sets/edition',
        height: 450,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The mint rebuilds the permalink on the bare host, which is the spelling the widget takes.
    it('should read a page the publisher spelled on the www host', async () => {
      const value = '<iframe src="https://www.soundcloud.com/anjunadeep/edition-586"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'anjunadeep/edition-586',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/edition-586',
        url: 'https://soundcloud.com/anjunadeep/edition-586',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should size a profile as a user', async () => {
      const value = '<iframe src="https://soundcloud.com/anjunadeep"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'anjunadeep',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep',
        url: 'https://soundcloud.com/anjunadeep',
        height: 450,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The widget refuses the token as a path segment and takes it as a parameter of its own.
    it('should move a private share token into the widget parameter', async () => {
      const value = html`
        <iframe
          src="https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy/s-vd94Qjk1b3m"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'porzadnyagile/063-ocena-stanu-zwinnosci-firmy',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy&secret_token=s-vd94Qjk1b3m',
        url: 'https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should not read a share token carrying an escaped slash as the token', async () => {
      const value = html`
        <iframe
          src="https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy/s-vd94Qjk1b3m%2Fx"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        src: 'https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy/s-vd94Qjk1b3m%2Fx',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // A share token is letters and digits after its `s-`: the same token with a hyphen answers 404.
    it('should not read a segment carrying a hyphen after s- as the token', async () => {
      const value = html`
        <iframe
          src="https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy/s-vd94-jk1b3m"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        src: 'https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy/s-vd94-jk1b3m',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep a track slug holding s- as part of the permalink', async () => {
      const value = '<iframe src="https://soundcloud.com/anjunadeep/glass-house"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'anjunadeep/glass-house',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/glass-house',
        url: 'https://soundcloud.com/anjunadeep/glass-house',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should not read a file named like a share token as the token', async () => {
      const value = '<iframe src="https://soundcloud.com/anjunadeep/demo/s-Xy12Ab.mp3"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })

    // Already a working player, so only the url and the height are recovered from the page.
    it('should keep a widget src that already names a page', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/anjunadeep/edition-586"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'anjunadeep/edition-586',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/edition-586',
        url: 'https://soundcloud.com/anjunadeep/edition-586',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // A second segment that is one of the user's own tabs names the profile, so the page is the
    // user and the player is the 450-tall one rather than the 166-tall track bar.
    const userTabSegments: Array<string> = [
      'albums',
      'comments',
      'favorites',
      'followers',
      'following',
      'groups',
      'likes',
      'popular-tracks',
      'reposts',
      'spotlight',
      'tracks',
    ]

    it.each(userTabSegments)(
      'should read a user tab as the profile it belongs to (/%s)',
      async (segment) => {
        const profileUrl = `https://soundcloud.com/anjunadeep/${segment}`
        const value = `<iframe src="${profileUrl}"></iframe>`
        const expected: EmbedResolverResult = {
          provider: 'soundcloud',
          id: `anjunadeep/${segment}`,
          src: `https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/${segment}`,
          url: profileUrl,
          height: 450,
        }

        expect(await extract(value)).toEqual(expected)
      },
    )

    // These first segments are SoundCloud's own sections, so none of them is a permalink and
    // none names a single item to size or to link to.
    const siteSectionUrls: Array<string> = [
      'https://soundcloud.com/tags/jazz',
      'https://soundcloud.com/discover',
      'https://soundcloud.com/search?q=jazz',
      'https://soundcloud.com/stream',
      'https://soundcloud.com/upload',
      'https://soundcloud.com/pages/terms',
      'https://soundcloud.com/imprint',
      'https://soundcloud.com/you/collection',
      'https://soundcloud.com/charts/top',
      'https://soundcloud.com/feed',
      'https://soundcloud.com/messages',
      'https://soundcloud.com/notifications',
      'https://soundcloud.com/people',
      'https://soundcloud.com/settings',
      'https://soundcloud.com/signin',
      'https://soundcloud.com/stations',
    ]

    it.each(siteSectionUrls)('should not read a site section as user content (%s)', async (url) => {
      const value = `<iframe src="${url}"></iframe>`
      const expected: EmbedResolverResult = { provider: 'soundcloud', src: url, height: 166 }

      expect(await extract(value)).toEqual(expected)
    })

    // A permalink is letters, digits, underscores and dashes, so a dotted segment names a file
    // the site serves, whatever its extension.
    it('should not read a dotted segment as a permalink', async () => {
      const value = '<iframe src="https://soundcloud.com/robots.txt"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        src: 'https://soundcloud.com/robots.txt',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // The shortener answers a redirect, so the code is not a permalink: reading it as one names
    // `soundcloud.com/{code}`, which does not exist. The widget resolves the short url itself.
    it('should hand a share short link to the widget rather than rebuild it as a page', async () => {
      const value = '<iframe src="https://on.soundcloud.com/AbCdEf"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        src: 'https://w.soundcloud.com/player/?url=https://on.soundcloud.com/AbCdEf',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a reference on the api-v2 host', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/293"></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/293',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/293',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the id up to its last digit when params are glued onto it', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1857599997color=%23ff5500auto_play=false"></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/1857599997',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1857599997',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the id from a player whose params are all glued with no separator', async () => {
      const value = html`
        <iframe
          allow="autoplay"
          frameborder="no"
          height="300"
          scrolling="no"
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1857599997color=%23ff5500auto_play=falsehide_related=falseshow_comments=trueshow_user=trueshow_reposts=falseshow_teaser=truevisual=true"
          width="100%"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/1857599997',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1857599997',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('a widget carrying no reference the resolver can read', () => {
    // The widget is served from a host of its own, so its `/player/` path is not a handle. The
    // carrier already frames a working player, and the publisher's query is the only thing that
    // says what it holds, so it survives untouched and nothing is minted around it.
    it('should leave the widget alone when no url parameter names anything', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?visual=true&color=ff5500"></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        src: 'https://w.soundcloud.com/player/?visual=true&color=ff5500',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    // A feed that escapes its own ampersands twice names the parameter `amp;url`, which holds the
    // reference but is not the parameter the widget reads either.
    it('should leave the widget alone when the feed escaped the url parameter away', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?amp;url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F293"></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        src: 'https://w.soundcloud.com/player/?amp;url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F293',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('the widget rebuilt around what it plays', () => {
    it('should drop the colour, the tabs and a written autoplay', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/960916747&amp;color=%23ff5500&amp;auto_play=true&amp;hide_related=true&amp;show_comments=false&amp;show_user=true&amp;show_reposts=false&amp;show_teaser=false"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/960916747',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/960916747',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the secret token a private track opens with', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?visual=true&amp;url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F1973903363&amp;show_artwork=true&amp;maxheight=1000&amp;maxwidth=678&amp;secret_token=s-fBVlZAx2dIY"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/1973903363',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1973903363&secret_token=s-fBVlZAx2dIY',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the track a list starts on', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?auto_play=false&amp;buying=false&amp;liking=false&amp;download=false&amp;sharing=false&amp;show_artwork=true&amp;show_comments=false&amp;show_playcount=false&amp;show_user=true&amp;hide_related=true&amp;visual=false&amp;start_track=0&amp;url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F2257128254"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/2257128254',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/2257128254&start_track=0',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep a token written beside a page the widget names', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy&amp;secret_token=s-vd94Qjk1b3m"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'porzadnyagile/063-ocena-stanu-zwinnosci-firmy',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy&secret_token=s-vd94Qjk1b3m',
        url: 'https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep a token written inside the page the widget names', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy%3Fsecret_token%3Ds-vd94Qjk1b3m"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'porzadnyagile/063-ocena-stanu-zwinnosci-firmy',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy&secret_token=s-vd94Qjk1b3m',
        url: 'https://soundcloud.com/porzadnyagile/063-ocena-stanu-zwinnosci-firmy',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep where a share link starts playback', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/stingray-edmonton/bill-henderson-chilliwack%23t%3D1%3A30"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'stingray-edmonton/bill-henderson-chilliwack',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/stingray-edmonton/bill-henderson-chilliwack%23t=1:30',
        url: 'https://soundcloud.com/stingray-edmonton/bill-henderson-chilliwack',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the page the widget names and drop its share tags', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player?url=https://soundcloud.com/stingray-edmonton/bill-henderson-chilliwack?si=fb17def8ba41488e8b761dbbd1e33cf5&amp;utm_source=clipboard&amp;utm_medium=text&amp;utm_campaign=social_sharing"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'stingray-edmonton/bill-henderson-chilliwack',
        src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/stingray-edmonton/bill-henderson-chilliwack',
        url: 'https://soundcloud.com/stingray-edmonton/bill-henderson-chilliwack',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('edge cases', () => {
    it('should keep a kind written in capitals as written', async () => {
      const value =
        '<iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/Playlists/44018"></iframe>'
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'Playlists/44018',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/Playlists/44018',
        height: 450,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should yield only the src, id and height for a bare iframe', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/playlists/44018"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'playlists/44018',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/playlists/44018',
        height: 450,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should drop the visual layout and size the classic player it leaves', async () => {
      const value = html`
        <iframe
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/292279199&visual=true"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/292279199',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/292279199',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should leave the height out when the player names nothing it can size', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?url=https%3A//example.com/x"></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        src: 'https://w.soundcloud.com/player/?url=https://example.com/x',
        height: 166,
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the carrier title when the snippet track link is empty', async () => {
      const value = html`
        <iframe
          title="Track by Artist"
          src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1"
        ></iframe>
        <div>
          <a href="https://soundcloud.com/artist">Artist</a> ·
          <a href="https://soundcloud.com/artist/track"></a>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/1',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1',
        url: 'https://soundcloud.com/artist/track',
        height: 166,
        title: 'Track by Artist',
        author: 'Artist',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should leave a sibling that is not the share snippet alone', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1"></iframe>
        <p>A caption the author wrote with one <a href="https://soundcloud.com/artist">link</a>.</p>
      `
      const expected = html`
        <div
          data-embed-provider="soundcloud"
          data-embed-id="tracks/1"
          data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1"
          data-embed-height="166"
        ></div>
        <p>A caption the author wrote with one <a href="https://soundcloud.com/artist">link</a>.</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should leave a sibling whose two links both name the track alone', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/41638331"></iframe>
        <p>Follow Me Hip Hop Instrumental <a href="http://soundcloud.com/305dopebeats/follow-me#">beat making</a> software <a href="http://soundcloud.com/305dopebeats/follow-me">305DopeBeats-Follow Me Hip Hop Instrumental</a></p>
      `
      const expected = html`
        <div
          data-embed-provider="soundcloud"
          data-embed-id="tracks/41638331"
          data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/41638331"
          data-embed-height="166"
        ></div>
        <p>Follow Me Hip Hop Instrumental <a href="http://soundcloud.com/305dopebeats/follow-me#">beat making</a> software <a href="http://soundcloud.com/305dopebeats/follow-me">305DopeBeats-Follow Me Hip Hop Instrumental</a></p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    // Two anchors is the whole shape check, so two anchors on a foreign host would supply the
    // author, the title and the url, and the block they sat in would then be deleted.
    it('should leave a sibling whose anchors are on a foreign host alone', async () => {
      const value = html`
        <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1"></iframe>
        <div>
          <a href="https://evil.test/artist">Artist</a> ·
          <a href="https://evil.test/artist/track">Track title</a>
        </div>
      `
      const expected = html`
        <div
          data-embed-provider="soundcloud"
          data-embed-id="tracks/1"
          data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1"
          data-embed-height="166"
        ></div>
        <div>
          <a href="https://evil.test/artist">Artist</a> ·
          <a href="https://evil.test/artist/track">Track title</a>
        </div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should return undefined for a foreign host carrying the player path', async () => {
      const value = html`
        <iframe
          src="https://evil.test/player/?url=https%3A//api.soundcloud.com/tracks/1"
        ></iframe>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })

  it('should be idempotent', async () => {
    const value = html`
      <iframe height="300" src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1"></iframe>
      <div>
        <a href="https://soundcloud.com/artist">Artist</a> ·
        <a href="https://soundcloud.com/artist/track">Track title</a>
      </div>
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })

  describe('the credit line as the feed ships it, before the paragraph passes', () => {
    it('should read the credit from the loose run of anchors after the frame', async () => {
      const value = html`
        <div>
          <iframe
            allow="autoplay; encrypted-media"
            scrolling="no"
            src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/123456789&amp;color=%23d18962&amp;auto_play=false"
            width="100%"
            frameborder="no"
            height="166"
          ></iframe
          ><a
            href="https://soundcloud.com/exampleartist"
            title="exampleartist"
            target="_blank"
            >exampleartist</a
          >
          ·
          <a
            href="https://soundcloud.com/exampleartist/example-mix-135"
            title="Example mix 135"
            target="_blank"
            >Example mix 135</a
          >
          <p><a href="https://example.com/mixes/example-mix-135.mp3">Download</a></p>
        </div>
      `
      const expected: EmbedResolverResult = {
        provider: 'soundcloud',
        id: 'tracks/123456789',
        src: 'https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/123456789',
        url: 'https://soundcloud.com/exampleartist/example-mix-135',
        height: 166,
        title: 'Example mix 135',
        author: 'exampleartist',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should remove the loose credit run so its links do not render twice', async () => {
      const value = html`
        <div>
          <iframe src="https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/1"></iframe>
          <a href="https://soundcloud.com/artist">Artist</a> ·
          <a href="https://soundcloud.com/artist/track">Track title</a>
          <p>Download</p>
        </div>
      `
      const expected = html`
        <div>
          <div
            data-embed-provider="soundcloud"
            data-embed-id="tracks/1"
            data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1"
            data-embed-url="https://soundcloud.com/artist/track"
            data-embed-height="166"
            data-embed-title="Track title"
            data-embed-author="Artist"
          ></div>
          <p>Download</p>
        </div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })
  })
})

// injectEnclosures offers every attachment to every url-keyed resolver, so this is the path where
// claiming a media url costs the reader the audio itself.
describeForEachParser('soundcloud through the pipeline', (parseHtml) => {
  const convert = (value: string, enclosures?: Array<{ url: string; type: string }>) => {
    return transformContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.com/post',
      enclosures,
    })
  }

  it('should leave an episode file the podcast host serves playable', async () => {
    const enclosures = [
      { url: 'https://feeds.soundcloud.com/stream/nameless-episode.oga', type: 'audio/ogg' },
    ]
    const expected = html`
      <audio data-enclosure="" controls src="https://feeds.soundcloud.com/stream/nameless-episode.oga"></audio>
      <p>Body</p>
    `

    expect(await convert('<p>Body</p>', enclosures)).toEqualHtml(expected)
  })

  it('should leave an image enclosure an image', async () => {
    const enclosures = [{ url: 'https://soundcloud.com/artist/artwork.jpg', type: 'image/jpeg' }]
    const expected = html`
      <img data-enclosure="" src="https://soundcloud.com/artist/artwork.jpg">
      <p>Body</p>
    `

    expect(await convert('<p>Body</p>', enclosures)).toEqualHtml(expected)
  })

  // A placeholder promising a track for a press kit is worse than a plain download link.
  it('should not turn a document enclosure into a player', async () => {
    const enclosures = [{ url: 'https://soundcloud.com/press/kit.pdf', type: 'application/pdf' }]
    const expected = html`
      <p>Body</p>
      <div
        data-file-url="https://soundcloud.com/press/kit.pdf"
        data-file-name="kit.pdf"
        data-file-type="application/pdf"
        data-enclosure=""
      ></div>
    `

    expect(await convert('<p>Body</p>', enclosures)).toEqualHtml(expected)
  })

  it('should frame the track a WordPress audio shortcode streams', async () => {
    const value = html`
      <audio
        class="wp-audio-shortcode"
        id="audio-5325-1"
        preload="none"
        style="width: 100%;"
        controls="controls"
      >
        <source
          type="audio/mpeg"
          src="http://feeds.soundcloud.com/stream/235469515-ontheregimen-core-strategies-for-building-muscle-gary-vaynerchuks-workout-plan.mp3?_=1"
        >
        <a href="http://feeds.soundcloud.com/stream/235469515-ontheregimen-core-strategies-for-building-muscle-gary-vaynerchuks-workout-plan.mp3">http://feeds.soundcloud.com/stream/235469515-ontheregimen-core-strategies-for-building-muscle-gary-vaynerchuks-workout-plan.mp3</a>
      </audio>
    `
    const expected = html`
      <div
        data-embed-provider="soundcloud"
        data-embed-id="tracks/235469515"
        data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/235469515"
        data-embed-height="166"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should frame the track an audio element streams on its own src', async () => {
    const value = html`
      <audio
        controls
        src="http://feeds.soundcloud.com/stream/1039766461-urodchenko-045-a-razreshenie-u-vas-imeetsya-feat-anton-kuzmin.mp3"
      ></audio>
    `
    const expected = html`
      <div
        data-embed-provider="soundcloud"
        data-embed-id="tracks/1039766461"
        data-embed-src="https://w.soundcloud.com/player/?url=https://api.soundcloud.com/tracks/1039766461"
        data-embed-height="166"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should keep an audio element whose other source is a file on another host', async () => {
    const value = html`
      <audio controls>
        <source src="https://feeds.soundcloud.com/stream/829184995-arizona-capitol-times-the-breakdown-the-breakdown-a-sine-die-surprise.mp3">
        <source src="https://example.com/wp-content/uploads/the-breakdown.mp3">
      </audio>
    `

    expect(await convert(value)).toEqualHtml(value)
  })

  it('should keep an audio element streaming a file that names no track', async () => {
    const value =
      '<audio controls src="https://feeds.soundcloud.com/stream/nameless-episode.mp3"></audio>'

    expect(await convert(value)).toEqualHtml(value)
  })
})

describeForEachParser('soundcloudEmbedResolver carrier title', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, soundcloudEmbedResolver)

  it('should drop the platform name the snippet writes in place of the track name', async () => {
    const value = html`
      <iframe src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/anjunadeep/edition-586" title="SoundCloud"></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'soundcloud',
      id: 'anjunadeep/edition-586',
      src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/edition-586',
      url: 'https://soundcloud.com/anjunadeep/edition-586',
      height: 166,
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should drop the YouTube label a copied snippet carries over', async () => {
    const value = html`
      <iframe src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/anjunadeep/edition-586" title="YouTube video player"></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'soundcloud',
      id: 'anjunadeep/edition-586',
      src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/edition-586',
      url: 'https://soundcloud.com/anjunadeep/edition-586',
      height: 166,
    }

    expect(await extract(value)).toEqual(expected)
  })

  it('should read the name the carrier states', async () => {
    const value = html`
      <iframe src="https://w.soundcloud.com/player/?url=https%3A//soundcloud.com/anjunadeep/edition-586" title="Anjunadeep Edition 586"></iframe>
    `
    const expected: EmbedResolverResult = {
      provider: 'soundcloud',
      id: 'anjunadeep/edition-586',
      src: 'https://w.soundcloud.com/player/?url=https://soundcloud.com/anjunadeep/edition-586',
      url: 'https://soundcloud.com/anjunadeep/edition-586',
      height: 166,
      title: 'Anjunadeep Edition 586',
    }

    expect(await extract(value)).toEqual(expected)
  })
})
