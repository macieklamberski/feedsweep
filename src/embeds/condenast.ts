import type { ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'condenast'

const hosts = ['player.cnevids.com', 'player-backend.cnevids.com']

// The loader's own url grammar, with the route words in the only case the server answers.
// `/script/video/{id}.js`, `/iframe/video/{id}` and `/embedjs/{player}/video/{id}.js` end in
// the video, and the oldest `/embed/{id}/{player}` starts with it.
const videoPathRegex = /^\/(?:script|iframe|embed(?:js)?\/[^/]+)\/video\/([^/]+?)(?:\.js)?\/?$/i
const legacyPathRegex = /^\/embed(?:js)?\/([^/]+)\/[^/]+\/?$/i

const sizes = {
  player: { ratio: '16/9' },
}

// Condé Nast's video player, shared by The New Yorker, Vanity Fair, Wired and the other brands.
// The script embed its share dialog writes names no frame url. `/iframe/video/{id}` is the frame
// url the loader's grammar parses, and it plays the same video.
export const condenastResolveEmbed: ResolveUrlEmbed = (url) => {
  const id = videoPathRegex.exec(url.pathname)?.[1] ?? legacyPathRegex.exec(url.pathname)?.[1]

  if (!id) {
    return
  }

  return {
    provider,
    id,
    src: `https://player.cnevids.com/iframe/video/${id}`,
    ...sizes.player,
  }
}

export const condenastIframeEmbedResolver = createUrlEmbedResolver(hosts, condenastResolveEmbed)

// The script embed, which writes a frame with no `src` and renders nothing in a feed.
export const condenastScriptEmbedResolver = createMarkupEmbedResolver(
  'script[src*="cnevids.com/" i]',
  (element, context) => {
    const url = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), hosts)

    if (!url) {
      return
    }

    return condenastResolveEmbed(url)
  },
)
