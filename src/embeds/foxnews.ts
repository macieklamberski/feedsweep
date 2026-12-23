import {
  composeQuery,
  encodePathSegment,
  getPathSegments,
  getQueryParam,
  isAnyOf,
  isHostOf,
} from 'trousse'
import type { EmbedRenderHint, EmbedResolverResult, ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { digitsRegex, parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const foxnewsProvider = 'foxnews'
const foxbusinessProvider = 'foxbusiness'

type FoxBrand = {
  provider: string
  playerHost: string
  pageHost: string
}

const foxnewsBrand: FoxBrand = {
  provider: foxnewsProvider,
  playerHost: 'video.foxnews.com',
  pageHost: 'www.foxnews.com',
}

const foxbusinessBrand: FoxBrand = {
  provider: foxbusinessProvider,
  playerHost: 'video.foxbusiness.com',
  pageHost: 'www.foxbusiness.com',
}

// The two brands are separate id spaces: a Fox Business id on the Fox News player answers 404 and
// its page url lands on the video index, so the carrier's own host is what names the brand.
const foxBrands = [foxnewsBrand, foxbusinessBrand]

const playerHosts = foxBrands.map((brand) => brand.playerHost)

const sizes = {
  // The player fills whatever frames it (`html, body { width: 100%; height: 100% }` on the embed
  // page), and Fox's own numbers for it are 16:9 throughout: 640 by 360 in the page's `og:video`
  // and in the iframe publishers paste, 466 by 263 in the script snippet.
  player: { ratio: '16/9' },
}

// `video-embed.html` is what Fox names as the player in the video page's `twitter:player` and
// `embedUrl`. Both players answer 404 for an unknown id.
const composeEmbed = (brand: FoxBrand, id: string): EmbedResolverResult => {
  return {
    provider: brand.provider,
    id,
    src: `https://${brand.playerHost}/v/video-embed.html${composeQuery({ video_id: id })}`,
    // The id comes out of the query decoded, and it goes into a path.
    url: `https://${brand.pageHost}/video/${encodePathSegment(id)}`,
    ...sizes.player,
  }
}

// Both carriers name the video in a query parameter, `id` on the script, `video_id` on the
// iframe, or the legacy video page in its path, and the rest of the query is the snippet's size
// or the embedding page's referrer. The ids of the retired root `embed.js` route are gone from
// both the player and the page.
export const foxnewsResolveEmbed: ResolveUrlEmbed = (url) => {
  const brand = foxBrands.find((brand) => isHostOf(url, brand.playerHost))
  const id = getQueryParam(url, 'video_id') ?? getQueryParam(url, 'id')
  const [route, page] = getPathSegments(url)

  if (!brand || !isAnyOf(route, 'v')) {
    return
  }

  // The legacy video page, `/v/{id}/{slug}/`, redirects to a page that refuses framing.
  if (page && digitsRegex.test(page)) {
    return composeEmbed(brand, page)
  }

  if (!isAnyOf(page, ['embed.js', 'video-embed.html'])) {
    return
  }

  if (!id) {
    return
  }

  return composeEmbed(brand, id)
}

// Fox's old share snippet is an `embed.js` script tag. The Fox News loader answers 404, and the
// Fox Business one still writes the `video-embed.html` iframe.
export const foxnewsScriptEmbedResolver = createMarkupEmbedResolver(
  playerHosts.map((host) => `script[src*="${host}/v/embed.js" i]`).join(', '),
  (element, context) => {
    const url = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), playerHosts)

    if (!url) {
      return
    }

    return foxnewsResolveEmbed(url)
  },
)

export const foxnewsIframeEmbedResolver = createUrlEmbedResolver(playerHosts, foxnewsResolveEmbed)

export const foxnewsRenderHint: EmbedRenderHint = {
  provider: foxnewsBrand.provider,
  // The player reads the literal `true` and ignores every other value.
  // The player starts unmuted, and muted is a separate rule the bare `autoplay` does not carry.
  autoplayParams: { autoplay: 'true' },
}

// Both brands' embed pages load the same Fox player bundle, so the same parameter starts it.
export const foxbusinessRenderHint: EmbedRenderHint = {
  provider: foxbusinessBrand.provider,
  autoplayParams: { autoplay: 'true' },
}
