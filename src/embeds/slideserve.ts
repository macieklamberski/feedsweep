import { getPathSegments, getQueryParam, isAnyOf, isHostOf } from 'trousse'
import type { ResolveUrlEmbed, TransformContext } from '../types.js'
import { flashVar } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createUrlEmbedResolver, matchNestedUrl } from '../utils/widgets.js'

const provider = 'slideserve'

// Exact: `cdn6.slideserve.com` and its siblings serve the slide images.
const hosts = ['slideserve.com', 'www.slideserve.com']

const movieFileRegex = /^\/video\/([^/]+)\.swf$/i
// The Flash player's `viewkey`, `presentation/{id}/{title}`.
const viewkeyRegex = /^[^/]+\/[^/]+\/(.+)/

const sizes = {
  player: { ratio: '300/271' },
}

// The server ignores a segment after the id.
const readEmbedId = (parsed: URL): string | undefined => {
  const [route, id] = getPathSegments(parsed)

  if (!isAnyOf(route, 'embed')) {
    return
  }

  return id
}

// The retired Flash player names the deck's movie, `/video/{id}.swf`, whose id the embed page
// takes.
const readFlashId = (parsed: URL, context: TransformContext | undefined): string | undefined => {
  const [file] = getPathSegments(parsed)

  if (!isAnyOf(file, 'player.swf')) {
    return
  }

  const nested = matchNestedUrl(getQueryParam(parsed, 'moviePath'), parsed, context)
  const movie = parseUrlOnHosts(nested, hosts, isHostOf)

  return movieFileRegex.exec(movie?.pathname ?? '')?.[1]
}

// No `url` and no `thumbnail`: the deck page is `/{user}/{slug}`, and the slide images sit on a
// numbered cdn host, neither of which the id composes.
const slideserveResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  const id = readEmbedId(url) ?? readFlashId(url, context)

  if (!id) {
    return
  }

  return {
    provider,
    id,
    src: `https://www.slideserve.com/embed/${id}`,
    ...sizes.player,
    title: viewkeyRegex.exec(flashVar(element, 'viewkey') ?? '')?.[1],
  }
}

// SlideServe's presentation iframe, `/embed/{id}`, and the Flash player it replaced.
export const slideserveEmbedResolver = createUrlEmbedResolver(hosts, slideserveResolveEmbed, {
  isOnHost: isHostOf,
})
