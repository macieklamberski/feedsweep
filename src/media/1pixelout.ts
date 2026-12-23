import { decodeBase64UrlBinary, getQueryParam } from 'trousse'
import type { MediaResolverResult, TransformContext, WidgetResolver } from '../types.js'
import { attr, readFlashQuery } from '../utils/dom.js'
import {
  audioFileRegex,
  completeNestedHost,
  flashFileRegex,
  getUrlHooks,
  parseRepairedUrl,
  parseUrlOnHosts,
} from '../utils/urls.js'
import {
  getNestedBaseUrl,
  matchUrl,
  pluginCarrierSelector,
  readCarrierUrl,
} from '../utils/widgets.js'

// Weebly's own copy has a resolver of its own, later in the list.
const weeblyHosts = ['weebly.com']

const httpUrlRegex = /^https?:\/\//i
const embedCallRegex = /AudioPlayer\.embed\(\s*["']([^"']+)["']\s*,\s*\{([^}]*)\}/g
const soundFileOptionRegex = /\bsoundFile\s*:\s*(["'])(.*?)\1/i
const titlesOptionRegex = /\btitles\s*:\s*(["'])(.*?)\1/i

// See: https://plugins.svn.wordpress.org/audio-player/tags/2.0.4.6/audio-player.php.
// `encodeSource` writes the file list as unpadded base64url, plus a stray `A` when the bit count
// is a multiple of six, which leaves a length `atob` refuses. A plain url's `:` fails `atob` too.
const decodeSource = (value: string): string => {
  const trimmed = value.length % 4 === 1 ? value.slice(0, -1) : value

  const binary = decodeBase64UrlBinary(trimmed)

  if (binary === undefined) {
    return value
  }

  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))
}

// The player splits `soundFile` and `titles` on commas into a playlist and starts at the first.
const composeAudio = (
  soundFile: string | undefined,
  titles: string | undefined,
  baseUrl: string | undefined,
  context: TransformContext,
): MediaResolverResult | undefined => {
  const file = soundFile ? decodeSource(soundFile).split(',')[0] : undefined

  // A name can decode as base64url into bytes that name no file.
  if (!file || !(httpUrlRegex.test(file) || audioFileRegex.test(file))) {
    return
  }

  const src = httpUrlRegex.test(file)
    ? file
    : getUrlHooks(context).resolveUrl(completeNestedHost(file), baseUrl)

  if (!src) {
    return
  }

  return {
    tag: 'audio',
    src,
    title: titles?.split(',')[0],
  }
}

// The 1 Pixel Out audio player, a `.swf` any publisher can host, which names its file in the
// `soundFile` flashvar or the swf url's query. Flash no longer runs, so the bar renders nothing.
export const onePixelOutFlashMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: pluginCarrierSelector,
  extract: (element, context) => {
    const player = parseRepairedUrl(matchUrl(readCarrierUrl(element), context))

    if (!player || !flashFileRegex.test(player.pathname)) {
      return
    }

    if (parseUrlOnHosts(player, weeblyHosts)) {
      return
    }

    const config = readFlashQuery(element)
    const titles = getQueryParam(config, 'titles')
    const soundFile = getQueryParam(config, 'soundFile')

    if (soundFile) {
      return composeAudio(soundFile, titles, context.baseUrl, context)
    }

    // A file named in the swf's own query sits on the swf's host.
    const baseUrl = getNestedBaseUrl(player, context)

    return composeAudio(getQueryParam(player, 'soundFile'), titles, baseUrl, context)
  },
}

// Version 2 of the WordPress plugin writes a `<p id="audioplayer_N">` holding fallback text, and
// an `AudioPlayer.embed` call naming that id swaps it for the player. The Joomla `rapid1pixelout`
// plugin writes `onepixeloutaudioplayer_{hex}`.
export const onePixelOutWidgetMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: [
    'p[id^="audioplayer_" i]',
    'div[id^="audioplayer_" i]',
    'p[id^="onepixeloutaudioplayer_" i]',
  ].join(', '),
  extract: (element, context) => {
    // Some copies also write a native player into the mount for browsers without Flash.
    if (element.querySelector('audio, video')) {
      return
    }

    const mountId = attr(element, 'id')

    // The call sits in a script beside the mount, or beside a wrapper around it.
    for (const script of element.ownerDocument.querySelectorAll('script')) {
      for (const [, id, options] of script.textContent?.matchAll(embedCallRegex) ?? []) {
        if (id !== mountId) {
          continue
        }

        const soundFile = soundFileOptionRegex.exec(options ?? '')?.[2]
        const titles = titlesOptionRegex.exec(options ?? '')?.[2]

        return composeAudio(soundFile, titles, context.baseUrl, context)
      }
    }
  },
}
