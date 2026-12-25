import { composeQuery, encodePathSegment, getQueryParam, isHostOf } from 'trousse'
import type { ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { parseRepairedUrl } from '../utils/urls.js'
import {
  createMarkupEmbedResolver,
  embedCarrierSelector,
  matchUrl,
  readCarrierUrl,
} from '../utils/widgets.js'

const provider = 'kindle'

const sizes = {
  card: { height: 550 },
}

// Each store serves the card on its own reader host, `{verb}.amazon.{store tld}`, such as
// `read.amazon.co.uk`, `lesen.amazon.de` or `ler.amazon.com.br`.
const readerHostRegex = /^[^.]+\.amazon\.(?:com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/

const cardPathRegex = /^\/kp\/card\/?$/i

// The Kindle preview card WordPress writes for an Amazon book, `read.amazon.com/kp/card?asin=…`.
// The cover derives from the ASIN alone on Amazon's image host.
export const kindleResolveEmbed: ResolveUrlEmbed = (url, element) => {
  if (!isHostOf(url, readerHostRegex) || !cardPathRegex.test(url.pathname)) {
    return
  }

  const asin = getQueryParam(url, 'asin')

  if (!asin) {
    return
  }

  // The reader host picks the storefront: `read.amazon.com` answers "This book isn't available" for
  // a book sold only on another store, and each host's oEmbed answers for its own store only.
  return {
    provider,
    id: `${url.hostname}/${asin}`,
    src: `https://${url.hostname}/kp/card${composeQuery({ asin })}`,
    // The ASIN comes out of the query decoded, and it goes into a path.
    thumbnail: `https://m.media-amazon.com/images/P/${encodePathSegment(asin)}.01._SCLZZZZZZZ_.jpg`,
    ...sizes.card,
    // The oEmbed writes the book's name here, never a player label.
    title: attr(element, 'title'),
  }
}

export const kindleEmbedResolver = createMarkupEmbedResolver(
  embedCarrierSelector,
  (element, context) => {
    const url = parseRepairedUrl(matchUrl(readCarrierUrl(element), context))

    return url && kindleResolveEmbed(url, element)
  },
)
