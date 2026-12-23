import {
  composeQuery,
  encodePathSegment,
  getQueryParam,
  getQueryParams,
  isHostOf,
  isHostOrSubdomainOf,
} from 'trousse'
import type { EmbedRenderHint, ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { getUrlHooks, parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'cloudflarestream'

const sizes = {
  player: { ratio: '16/9' },
}

const hosts = [
  'cloudflarestream.com', // Every publisher's own `customer-{accountCode}` subdomain
  'videodelivery.net',
]

// On the shared host the player answers under `iframe.` only: the bare host 404s the same path.
const deliveryPlayerHosts = ['iframe.videodelivery.net']

const playerPathRegex = /^\/([^/]+)\/iframe\/?$/i
const deliveryPathRegex = /^\/([^/]+)\/?$/

// The start position and whether the video repeats, the playback parameters the player reads.
const playbackParams = ['startTime', 'loop']

const composeThumbnail = (videoId: string, host: string): string => {
  return `https://${host}/${videoId}/thumbnails/thumbnail.jpg`
}

const readVideoId = (parsed: URL): string | undefined => {
  if (isHostOf(parsed, deliveryPlayerHosts)) {
    return deliveryPathRegex.exec(parsed.pathname)?.[1]
  }

  if (isHostOrSubdomainOf(parsed, hosts)) {
    return playerPathRegex.exec(parsed.pathname)?.[1]
  }
}

export const cloudflarestreamResolveEmbed: ResolveUrlEmbed = (url, _element, context) => {
  const videoId = readVideoId(url)

  if (!videoId) {
    return
  }

  const isDelivery = isHostOf(url, deliveryPlayerHosts)
  const playerPath = isDelivery ? `/${videoId}` : `/${videoId}/iframe`
  // `iframe.videodelivery.net/{videoId}/thumbnails/thumbnail.jpg` answers with the player page.
  // The image is served from the bare host.
  const thumbnailHost = isDelivery ? 'videodelivery.net' : url.hostname
  // A relative `poster` would resolve against the feed, not the player, so it is not read.
  const poster = getUrlHooks(context).resolveUrl(getQueryParam(url, 'poster'))

  return {
    provider,
    // The bare `videodelivery.net` serves every account's video, so the id needs no account code.
    id: videoId,
    src: `https://${url.hostname}${playerPath}${composeQuery(getQueryParams(url, playbackParams))}`,
    thumbnail: poster ?? composeThumbnail(videoId, thumbnailHost),
    ...sizes.player,
  }
}

// The Cloudflare Stream iframe, naming the video in its path.
export const cloudflarestreamIframeEmbedResolver = createUrlEmbedResolver(
  hosts,
  cloudflarestreamResolveEmbed,
)

// Cloudflare Stream's loader script, which writes the player into an empty sibling div. A reader
// runs no script, so the video is only in the loader's own `?video=`.
export const cloudflarestreamScriptEmbedResolver = createMarkupEmbedResolver(
  'script[src*="videodelivery.net/embed/" i], script[src*="cloudflarestream.com/embed/" i]',
  (element, context) => {
    // The selector matches a substring any host can carry, so the host is checked here.
    const parsed = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), hosts)
    const videoId = getQueryParam(parsed, 'video')

    if (!videoId) {
      return
    }

    // The loader's `video` comes out of its query decoded, and it goes into a path.
    const segment = encodePathSegment(videoId)

    // The loader names no account, so the video is rebuilt on the shared host, which holds it
    // whichever account uploaded it.
    return {
      provider,
      id: videoId,
      src: `https://iframe.videodelivery.net/${segment}`,
      thumbnail: composeThumbnail(segment, 'videodelivery.net'),
      ...sizes.player,
    }
  },
)

export const cloudflarestreamRenderHint: EmbedRenderHint = {
  provider,
  autoplayParams: { autoplay: 'true' },
}
