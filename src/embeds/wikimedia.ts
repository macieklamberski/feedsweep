import { composeQuery, decodePathSegment, getOrigin, parseUrl } from 'trousse'
import type { EmbedResolverResult, WidgetResolver } from '../types.js'
import { attr } from '../utils/dom.js'
import {
  isMediaWikiFilePage,
  parseMediaWikiFileName,
  placeholderBaseUrl,
  videoFileRegex,
} from '../utils/urls.js'
import { createMarkupEmbedResolver, readRepairedCarrierUrl } from '../utils/widgets.js'

const provider = 'wikimedia'

const sizes = {
  video: { ratio: '16/9' },
}

const extensionRegex = /\.[^.]+$/
const underscoreRegex = /_/g

// `Special:FilePath` snaps a width to a fixed set and serves a request for 640 at 960. A width on
// an audio file answers with a generic 3 KB icon rather than the file, so only video asks for one.
const posterWidth = 960

// Commons spells a name `Amy_Johnson_England_to_Australia_Solo_Flight,_1930.webm`.
export const composeFileTitle = (fileName: string): string | undefined => {
  return (decodePathSegment(fileName) ?? fileName)
    .replace(extensionRegex, '')
    .replace(underscoreRegex, ' ')
}

// `Special:FilePath/{name}` redirects to the file itself, keyed on the name alone, with no
// signature and no expiry. The wiki that framed the file serves it whether or not the upload
// lives on Commons, so the host comes from the carrier rather than from a fixed host.
export const composeFilePathUrl = (
  url: string,
  fileName: string,
  width?: number,
): string | undefined => {
  const parsed = parseUrl(url, placeholderBaseUrl)

  if (!parsed || !getOrigin(parsed)) {
    return
  }

  const query = composeQuery(width ? { width } : {})

  return `https://${parsed.hostname}/wiki/Special:FilePath/${fileName}${query}`
}

// The file's description page on the wiki that framed it. `File:` is the namespace name every
// wiki answers to.
const composeFilePageUrl = (url: string, fileName: string): string | undefined => {
  const parsed = parseUrl(url, placeholderBaseUrl)

  if (!parsed || !getOrigin(parsed)) {
    return
  }

  return `https://${parsed.hostname}/wiki/File:${fileName}`
}

// The url Commons' "Embed this file" dialog writes. Without `embedplayer` the same address answers
// with the file's description page.
const composePlayerUrl = (url: string, fileName: string): string | undefined => {
  const page = composeFilePageUrl(url, fileName)

  return page && `${page}?embedplayer=yes`
}

// MediaWiki's TimedMediaHandler frames its own player for a freely licensed file, and that player
// carries the subtitles and the attribution the raw file does not.
export const wikimediaEmbedResolver: WidgetResolver = createMarkupEmbedResolver(
  'iframe',
  (element, context): EmbedResolverResult | undefined => {
    const source = readRepairedCarrierUrl(element, context)

    if (!source || !isMediaWikiFilePage(source) || !videoFileRegex.test(source)) {
      return
    }

    const fileName = parseMediaWikiFileName(source)
    const src = fileName && composePlayerUrl(source, fileName)

    if (!fileName || !src) {
      return
    }

    const result: EmbedResolverResult = {
      provider,
      id: fileName,
      src,
      url: composeFilePageUrl(source, fileName),
      ...sizes.video,
    }

    const thumbnail = composeFilePathUrl(source, fileName, posterWidth)

    if (thumbnail) {
      result.thumbnail = thumbnail
    }

    const title = attr(element, 'title') ?? composeFileTitle(fileName)

    if (title) {
      result.title = title
    }

    return result
  },
)
