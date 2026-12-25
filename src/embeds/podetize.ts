import { composeQuery, getQueryParam, isAnyOf, trimObject } from 'trousse'
import type { EmbedResolverResult, ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'podetize'

const hosts = ['player.podetize.com']

const sizes = {
  // Fluid in width and fixed in height: every iframe the corpus carries states 200, which is
  // what Podetize's own snippet writes. The player card itself measured 218 tall at 520 wide in
  // Chrome (2026-09-06), so the snippet clips it slightly and is kept all the same.
  player: { height: 200 },
}

// The player answers 200 for any id and asks `feeds.podetize.com/ep/{id}/playerparams` for the
// episode, which is where the id space shows: a real episode returns its params and an invented
// or deleted one an empty body or a 404 (2026-09-06).
const composeEmbed = (id: string, isEpisodeMode: boolean): EmbedResolverResult => {
  const query = composeQuery(trimObject({ id, epmode: isEpisodeMode ? 'true' : undefined }))

  return {
    provider,
    id,
    src: `https://player.podetize.com/${query}`,
    ...sizes.player,
  }
}

export const podetizeResolveEmbed: ResolveUrlEmbed = (url) => {
  const id = getQueryParam(url, 'id')

  if (url.pathname !== '/' || !id) {
    return
  }

  const isEpisodeMode = isAnyOf(getQueryParam(url, 'epmode'), 'true')

  return composeEmbed(id, isEpisodeMode)
}

// Podetize's ShowCastR loader script mounts the player where it stands, and a reader strips it.
export const podetizeScriptEmbedResolver = createMarkupEmbedResolver(
  hosts.map((host) => `script[src*="${host}/loadShowcasePlayer.js" i][data]`).join(', '),
  (element, context) => {
    const id = attr(element, 'data')

    // The selector matches a substring any host can carry, so the host is checked here.
    if (!parseUrlOnHosts(matchUrl(attr(element, 'src'), context), hosts) || !id) {
      return
    }

    return composeEmbed(id, attr(element, 'epmode') === 'true')
  },
)

// The player.podetize.com iframe, carrying the episode id and mode as query parameters.
export const podetizeIframeEmbedResolver = createUrlEmbedResolver(hosts, podetizeResolveEmbed)
