import { composeFilePathUrl, composeFileTitle } from '../embeds/wikimedia.js'
import type { MediaResolverResult, WidgetResolver } from '../types.js'
import { attr } from '../utils/dom.js'
import {
  audioFileRegex,
  isMediaWikiFilePage,
  parseMediaWikiFileName,
  parseRepairedUrl,
  repairUrl,
} from '../utils/urls.js'
import { matchUrl, readCarrierUrl } from '../utils/widgets.js'

// A MediaWiki file page for audio frames a player 20 pixels tall, and `Special:FilePath` offers
// it only a generic file icon in place of a poster, so the file plays as a native element.
export const wikimediaMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: 'iframe',
  extract: (element, context) => {
    const matched = matchUrl(readCarrierUrl(element), context)
    const url = parseRepairedUrl(matched)
    // Read as a string, since a parsed url percent-encodes a name such as `Köln.webm`.
    const source = repairUrl(matched)

    if (!url || !isMediaWikiFilePage(source) || !audioFileRegex.test(source)) {
      return
    }

    const fileName = parseMediaWikiFileName(source)
    // No width: a width is what turns this address into the file icon.
    const file = fileName && composeFilePathUrl(url, fileName)

    if (!fileName || !file) {
      return
    }

    const result: MediaResolverResult = { tag: 'audio', src: file }
    const title = attr(element, 'title') ?? composeFileTitle(fileName)

    if (title) {
      result.title = title
    }

    return result
  },
}
