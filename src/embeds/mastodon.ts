import { getOrigin, isPlainObject, type MatchedUrl, type Nullish, parseMatchedUrl } from 'trousse'
import type { EmbedRenderHint, EmbedResolverResult } from '../types.js'
import { attr, find } from '../utils/dom.js'
import { readPixels } from '../utils/hints.js'
import { createMarkupEmbedResolver, matchUrl, readCarrierUrl } from '../utils/widgets.js'

const provider = 'mastodon'

export type MastodonStatus = {
  origin: string
  host: string
  user: string
  id: string
}

const embedRouteEndRegex = /\/embed\/?$/i
// A full handle, /@user@origin/{id}, 302s to a page served x-frame-options: DENY.
// Six or more digits keep brunch.co.kr/@{user}/{n} posts out of the Discourse cite path.
const statusPathRegex = /^\/@(?<user>[\w.-]+)\/(?<id>\d{6,})(?:\/embed)?\/?$/i
// The ActivityPub spelling of the same status, which plays the same embed.
const usersStatusPathRegex = /^\/users\/(?<user>[\w.-]+)\/statuses\/(?<id>\d{6,})(?:\/embed)?\/?$/i

// Any host filing posts under an author and a number takes this shape, brunch.co.kr among them.
export const parseMastodonStatus = (
  link: Nullish<MatchedUrl | URL>,
): MastodonStatus | undefined => {
  const parsed = link instanceof URL ? link : parseMatchedUrl(link)
  const origin = getOrigin(parsed)

  if (!parsed || !origin) {
    return
  }

  const match = statusPathRegex.exec(parsed.pathname) ?? usersStatusPathRegex.exec(parsed.pathname)

  if (!match?.groups) {
    return
  }

  return { origin, host: parsed.host, user: match.groups.user, id: match.groups.id }
}

const composeEmbedResult = (status: MastodonStatus): EmbedResolverResult => {
  return {
    provider,
    // A status id is unique only within its instance, so the host travels in the id.
    id: `${status.host}/${status.id}`,
    src: `${status.origin}/@${status.user}/${status.id}/embed`,
    url: `${status.origin}/@${status.user}/${status.id}`,
    // The path names the user alone and the url carries the instance, so the handle is built
    // from the pair.
    author: `@${status.user}@${status.host}`,
    // On a federated network the instance is the thing that published the post, and it is
    // what the platform's own oEmbed reports as its provider name.
    publisher: status.host,
  }
}

// A Mastodon status: an iframe before 4.3, and from 4.3 a blockquote only embed.js hydrates.
// WordPress strips embed.js, and the blockquote holds no post text, only a logo, a caption and a
// link.
export const mastodonBlockquoteEmbedResolver = createMarkupEmbedResolver(
  // aside.mastodon-embed is a hand-typed quote carrying the post's body text, and
  // div.mastodon-embed only wraps the iframe.
  'iframe[src], blockquote.mastodon-embed, x-mastodon-embed[url]',
  (element, context) => {
    const src = matchUrl(readCarrierUrl(element), context)

    // The status iframe is matched by its src, with or without the mastodon-embed class.
    if (element.localName === 'iframe' && !embedRouteEndRegex.test(src)) {
      return
    }

    const status = [
      src,
      matchUrl(attr(element, 'data-embed-url'), context),
      matchUrl(attr(element, 'url'), context),
      matchUrl(attr(find(element, 'a[href]'), 'href'), context),
    ]
      .map((link) => parseMastodonStatus(link))
      .find(Boolean)

    if (!status) {
      return
    }

    return composeEmbedResult(status)
  },
)

// Embetty's embetty-mastodon names the status url in `status` and renders nothing until its
// script fetches the post from embetty's own server.
// See: https://github.com/heiseonline/embetty/blob/master/embetty/src/embed/mastodon.ts.
export const mastodonEmbettyEmbedResolver = createMarkupEmbedResolver(
  'embetty-mastodon[status]',
  (element, context) => {
    const status = parseMastodonStatus(matchUrl(attr(element, 'status'), context))

    if (!status) {
      return
    }

    return composeEmbedResult(status)
  },
)

// The player reports its height only when asked: post `setHeight` into the frame once it has
// loaded and it answers with the same type and the rendered height. The frame is served by the
// publisher's instance, so it has no origin to name here and the reader matches the frame's own.
export const readMastodonHeight = (data: unknown): number | undefined => {
  if (!isPlainObject(data) || data.type !== 'setHeight') {
    return
  }

  return readPixels(data.height)
}

export const mastodonRenderHint: EmbedRenderHint = {
  provider,
  requestHeight: { type: 'setHeight', id: 0 },
  readHeight: readMastodonHeight,
}
