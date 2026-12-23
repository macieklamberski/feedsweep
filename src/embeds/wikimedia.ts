import { composeQuery, decodePathSegment, getOrigin } from 'trousse'
import type { EmbedResolverResult, WidgetResolver } from '../types.js'
import { attr } from '../utils/dom.js'
import {
  isMediaWikiFilePage,
  parseMediaWikiFileName,
  parseRepairedUrl,
  repairUrl,
  videoFileRegex,
} from '../utils/urls.js'
import { createMarkupEmbedResolver, matchUrl, readCarrierUrl } from '../utils/widgets.js'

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
  url: URL,
  fileName: string,
  width?: number,
): string | undefined => {
  if (!getOrigin(url)) {
    return
  }

  const query = composeQuery(width ? { width } : {})

  return `https://${url.hostname}/wiki/Special:FilePath/${fileName}${query}`
}

// The file's description page on the wiki that framed it. `File:` is the namespace name every
// wiki answers to.
const composeFilePageUrl = (url: URL, fileName: string): string | undefined => {
  if (!getOrigin(url)) {
    return
  }

  return `https://${url.hostname}/wiki/File:${fileName}`
}

// The url Commons' "Embed this file" dialog writes. Without `embedplayer` the same address answers
// with the file's description page.
const composePlayerUrl = (url: URL, fileName: string): string | undefined => {
  const page = composeFilePageUrl(url, fileName)

  return page && `${page}?embedplayer=yes`
}

// MediaWiki's TimedMediaHandler frames its own player for a freely licensed file, and that player
// carries the subtitles and the attribution the raw file does not.
export const wikimediaEmbedResolver: WidgetResolver = createMarkupEmbedResolver(
  'iframe',
  (element, context): EmbedResolverResult | undefined => {
    const matched = matchUrl(readCarrierUrl(element), context)
    const url = parseRepairedUrl(matched)
    // Read as a string, since a parsed url percent-encodes a name such as `Köln.webm`.
    const source = repairUrl(matched)

    if (!url || !isMediaWikiFilePage(source) || !videoFileRegex.test(source)) {
      return
    }

    const fileName = parseMediaWikiFileName(source)
    const src = fileName && composePlayerUrl(url, fileName)

    if (!fileName || !src) {
      return
    }

    const result: EmbedResolverResult = {
      provider,
      id: fileName,
      src,
      url: composeFilePageUrl(url, fileName),
      ...sizes.video,
    }

    const thumbnail = composeFilePathUrl(url, fileName, posterWidth)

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
