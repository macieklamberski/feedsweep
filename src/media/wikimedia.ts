import { composeFilePathUrl, composeFileTitle } from '../embeds/wikimedia.js'
import type { MediaResolverResult, WidgetResolver } from '../types.js'
import { attr } from '../utils/dom.js'
import {
  audioFileRegex,
  isMediaWikiFilePage,
  parseMediaWikiFileName,
  parseRepairedUrl,
} from '../utils/urls.js'
import { matchUrl, readCarrierUrl } from '../utils/widgets.js'

// A MediaWiki file page for audio frames a player 20 pixels tall, and `Special:FilePath` offers
// it only a generic file icon in place of a poster, so the file plays as a native element.
export const wikimediaMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: 'iframe',
  extract: (element, context) => {
    const source = parseRepairedUrl(matchUrl(readCarrierUrl(element), context))

    if (!source || !isMediaWikiFilePage(source.href) || !audioFileRegex.test(source.href)) {
      return
    }

    const fileName = parseMediaWikiFileName(source.href)
    // No width: a width is what turns this address into the file icon.
    const file = fileName && composeFilePathUrl(source, fileName)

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
