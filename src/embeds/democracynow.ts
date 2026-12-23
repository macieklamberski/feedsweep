import { getPathSegments, isAnyOf } from 'trousse'
import type { EmbedResolverResult, ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'democracynow'

const sizes = {
  player: { ratio: '16/9' },
}

const hosts = ['democracynow.org']

// The path after `/embed/` names the item, and each kind has its own page.
const composeEmbed = (path: string, page: string): EmbedResolverResult => {
  return {
    provider,
    id: path,
    src: `https://www.democracynow.org/embed/${path}`,
    url: `https://www.democracynow.org/${page}`,
    ...sizes.player,
  }
}

// Democracy Now!'s video player, `/embed/{kind}/{y}/{m}/{d}`, which plays a day's whole show or
// its headlines, or one story when a slug follows the date. The server matches the route words in
// their own case only.
export const democracynowResolveEmbed: ResolveUrlEmbed = (url) => {
  const [embed, kind, year, month, day, slug, ...rest] = getPathSegments(url)

  if (!isAnyOf(embed, 'embed') || !day || rest.length > 0) {
    return
  }

  const date = `${year}/${month}/${day}`

  if (isAnyOf(kind, 'story')) {
    if (!slug) {
      return
    }

    return composeEmbed(`story/${date}/${slug}`, `${date}/${slug}`)
  }

  if (slug) {
    return
  }

  if (isAnyOf(kind, 'show')) {
    return composeEmbed(`show/${date}`, `shows/${date}`)
  }

  if (isAnyOf(kind, 'headlines')) {
    return composeEmbed(`headlines/${date}`, `${date}/headlines`)
  }
}

export const democracynowIframeEmbedResolver = createUrlEmbedResolver(
  hosts,
  democracynowResolveEmbed,
)

// Democracy Now!'s retired v2 loader script, `/embed_show_v2/{width}/{y}/{m}/{d}/story/{slug}`,
// which answers 404.
export const democracynowScriptEmbedResolver = createMarkupEmbedResolver(
  hosts.map((host) => `script[src*="${host}/embed_show_v2" i]`).join(', '),
  (element, context) => {
    const parsed = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), hosts)

    if (!parsed) {
      return
    }

    const [loader, , year, month, day, kind, item, ...rest] = getPathSegments(parsed)

    if (!isAnyOf(loader, 'embed_show_v2') || !item || rest.length > 0) {
      return
    }

    const date = `${year}/${month}/${day}`

    if (isAnyOf(kind, 'story')) {
      return composeEmbed(`story/${date}/${item}`, `${date}/${item}`)
    }
  },
)
