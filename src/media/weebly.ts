import { getQueryParam, isAnyOf } from 'trousse'
import type { WidgetResolver } from '../types.js'
import { flashVars, parseFlashVars } from '../utils/dom.js'
import { audioFileRegex, imageFileRegex } from '../utils/urls.js'
import { matchUrl, pluginCarrierSelector, readCarrierUrlOnHosts } from '../utils/widgets.js'

const hosts = ['weebly.com']
const audioPlayerPath = '/weebly/apps/audioPlayer2.swf'

// The upload path is /uploads/b/{user}-{pathId}/{name}, which only the poster url carries.
const cssUrlRegex = /url\(([^)]*)\)/gi
const leadingQuoteRegex = /^['"]/
const quoteRegex = /['"]/
const uploadsPathRegex = /\/uploads\/[\s\S]/i

// The poster url as written in the first css url naming an upload, up to its closing quote.
const readPosterUrl = (styleText: string): string | undefined => {
  // Every `url(` before the last `)` closes, so none is scanned to the end and refused.
  const closed = styleText.slice(0, styleText.lastIndexOf(')') + 1)

  for (const [, inner] of closed.matchAll(cssUrlRegex)) {
    const value = inner.trimStart().replace(leadingQuoteRegex, '')
    const quoteAt = value.search(quoteRegex)
    const url = quoteAt === -1 ? value : value.slice(0, quoteAt)

    if (quoteAt !== -1 && value.slice(quoteAt + 1).trim()) {
      continue
    }

    if (uploadsPathRegex.test(url)) {
      return url
    }
  }
}

// Weebly's feed exporter prepends the site origin to the page's //www.weebly.com/uploads/… poster,
// giving //www.weebly.comhttp://{site}/uploads/…. The url after the prefix is the one that serves.
const mangledPosterPrefixRegex = /^\/\/www\.weebly\.com(?=https?:\/\/)/i

// A wrapper already holding a real player is a third-party embed sitting in Weebly's video
// block, not an upload facade. Replacing it would destroy whatever resolved it.
const resolvedSelector = '[data-embed-src], video, audio'
const liveIframeSelector = 'iframe[src]:not([src="about:blank"])'

// Weebly ships an uploaded video as a wrapper around an about:blank iframe its player JS fills.
// Weebly stores the upload and its poster under one name, so the poster url also names the mp4.
// The file url is not written anywhere in the markup.
export const weeblyVideoMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: '.wsite-video-wrapper',
  extract: (element) => {
    // A wrapper holding a live player is a third-party embed that replacing would destroy.
    if (element.querySelector(resolvedSelector) || element.querySelector(liveIframeSelector)) {
      return
    }

    // The wrapper's numeric id is the element id, not the upload name, and 404s as a file name.
    // Real wrappers carry no title="Video: …" to take the name from.
    const styleText = element.querySelector('style')?.textContent ?? ''
    const posterUrl = readPosterUrl(styleText)?.replace(mangledPosterPrefixRegex, '')

    if (!posterUrl || !imageFileRegex.test(posterUrl)) {
      return
    }

    return {
      tag: 'video',
      // The stored name keeps its _NNN suffix and the style block often writes a cache-buster past
      // it, …/clip_176.jpg?1600, so only the extension changes between the two files.
      src: posterUrl.replace(imageFileRegex, '.mp4$2'),
      // Weebly writes the poster protocol-relative, //www.weebly.com/uploads/…, and
      // convertWidgets gives it a scheme.
      poster: posterUrl,
    }
  },
}

// The Flash audio block: Flash no longer runs, and the mp3 url and its label sit in flashvars.
export const weeblyFlashMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: pluginCarrierSelector,
  extract: (element, context) => {
    const player = readCarrierUrlOnHosts(element, hosts, context)

    if (!player || !isAnyOf(player.pathname, audioPlayerPath)) {
      return
    }

    const config = parseFlashVars(flashVars(element))
    const src = getQueryParam(config, 'soundFile')

    if (!src || !audioFileRegex.test(matchUrl(src, context))) {
      return
    }

    return {
      tag: 'audio',
      src,
      title: getQueryParam(config, 'titles'),
    }
  },
}
