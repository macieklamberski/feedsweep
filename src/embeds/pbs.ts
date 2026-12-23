import {
  composeQuery,
  encodePathSegment,
  getPathSegments,
  getQueryParam,
  getQueryParams,
  isAnyOf,
  isHostOf,
  type Nullish,
  parseMatchedUrl,
  toMap,
} from 'trousse'
import type {
  EmbedRenderHint,
  EmbedResolverResult,
  ResolveUrlEmbed,
  TransformContext,
} from '../types.js'
import { flashVars, readFlashQuery } from '../utils/dom.js'
import { absoluteUrlRegex, getUrlHooks } from '../utils/urls.js'
import { createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'pbs'

const playerHosts = ['player.pbs.org']

// The retired player host, which redirects to the player host on the same path.
const legacyHosts = ['video.pbs.org']

// Member stations' player hosts, which serve the player's routes and ids or redirect onto them.
const stationPlayerHosts = [
  'video.nhptv.org',
  'video.rmpbs.org',
  'video.unctv.org',
  'video.whyy.org',
  'video.wttw.com',
  'watch.weta.org',
]

// The retired Flash player's host, which also serves files, and the CDN host that served the same
// Flash player.
const flashHosts = ['www-tc.pbs.org', 'dgjigvacl6ipj.cloudfront.net']

const flashPlayerPaths = [
  '/video/media/swf/PBSPlayer.swf',
  '/s3/pbs.videoportal-prod.cdn/media/swf/PBSPlayer.swf',
  '/media/swf/PBSPlayer.swf',
]

// The route a carrier names, against the id space it belongs to. `viralplayer` and
// `widget/partnerplayer` serve each other's numeric ids; `partnerplayer` takes a base64url slug
// and answers an error shell for a numeric one.
const idSpaces = toMap({
  viralplayer: 'viralplayer',
  'widget/partnerplayer': 'viralplayer',
  partnerplayer: 'partnerplayer',
})

// The route word of a portal url in the Flash player's `video` flashvar, against the player route
// that serves the id after it.
const flashPortalRoutes = toMap({
  videoplayerinfo: 'viralplayer',
  videoinfo: 'partnerplayer',
})

// The clip bounds and the chapter, the playback parameters the player reads besides the id.
const playbackParams = ['start', 'end', 'chapter']

// The viral player shows a top bar above its 16:9 video, and the partner players show none.
const sizes = {
  player: { ratio: '16/9' },
}
const viralTopBarHeight = 40

// The route qualifies the id, since a numeric id also fits the slug alphabet and an id alone
// addresses neither space.
const composeEmbed = (
  route: string,
  videoId: Nullish<string>,
  query = '',
): EmbedResolverResult | undefined => {
  const idSpace = idSpaces.get(route.toLowerCase())

  if (!videoId || !idSpace) {
    return
  }

  return {
    provider,
    id: `${idSpace}/${videoId}`,
    src: `https://player.pbs.org/${route}/${videoId}/${query}`,
    ...sizes.player,
    ratioHeightOffset: isAnyOf(route, 'viralplayer') ? viralTopBarHeight : undefined,
  }
}

// The Flash player names the video in its `video` flashvar, as the numeric id the viral player
// serves or as a station portal's url. It reads `start` and `end` from its flashvars as the viral
// player reads them from its query.
// Every carrier writes `player=viral`, so no other player is known to map onto it.
const readFlashCarrier = (
  url: URL,
  element: Element | undefined,
  context: TransformContext | undefined,
): EmbedResolverResult | undefined => {
  const params = readFlashQuery(element)

  if (
    !isAnyOf(url.pathname, flashPlayerPaths) ||
    !isAnyOf(getQueryParam(params, 'player'), 'viral')
  ) {
    return
  }

  const video = getQueryParam(params, 'video')
  // The viral player ignores a zero `start` or `end`, which every real Flash carrier writes.
  const flashQuery = flashVars(element) ?? ''
  const playback = getQueryParams(flashQuery, playbackParams)
  const picked = Object.entries(playback).filter(([, value]) => Number(value) !== 0)
  const query = composeQuery(Object.fromEntries(picked))

  // A station portal's url holds the numeric id or the partner slug after its route word.
  const isPortalUrl = absoluteUrlRegex.test(getUrlHooks(context).repairUrl(video ?? ''))
  const portal = isPortalUrl ? parseMatchedUrl(matchUrl(video, context)) : undefined

  if (portal) {
    const [portalRoute = '', videoId] = getPathSegments(portal)
    const route = flashPortalRoutes.get(portalRoute.toLowerCase())

    if (!route) {
      return
    }

    return composeEmbed(route, videoId, query)
  }

  // The flashvar comes out decoded, and it goes into a path beside the raw path spelling.
  return composeEmbed('viralplayer', video ? encodePathSegment(video) : undefined, query)
}

// PBS's offsite player, which renders on its own but names no page and no poster.
export const pbsResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  if (isHostOf(url, flashHosts)) {
    return readFlashCarrier(url, element, context)
  }

  const segments = getPathSegments(url)
  const route = segments.slice(0, -1).join('/')

  // The retired host served the viral route alone.
  if (isHostOf(url, legacyHosts) && !isAnyOf(route, 'viralplayer')) {
    return
  }

  return composeEmbed(route, segments.at(-1), composeQuery(getQueryParams(url, playbackParams)))
}

export const pbsIframeEmbedResolver = createUrlEmbedResolver(playerHosts, pbsResolveEmbed)

export const pbsLegacyIframeEmbedResolver = createUrlEmbedResolver(legacyHosts, pbsResolveEmbed)

export const pbsStationIframeEmbedResolver = createUrlEmbedResolver(
  stationPlayerHosts,
  pbsResolveEmbed,
)

export const pbsFlashEmbedResolver = createUrlEmbedResolver(flashHosts, pbsResolveEmbed)

export const pbsRenderHint: EmbedRenderHint = {
  provider,
  // The player reads `autoplay` as true for the string `true` alone, so `autoplay=1` stays paused.
  autoplayParams: { autoplay: 'true' },
}
