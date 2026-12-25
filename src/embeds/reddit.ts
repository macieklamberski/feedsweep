import { getPathSegments, isAnyOf, isPlainObject } from 'trousse'
import type {
  EmbedRenderHint,
  EmbedResolverResult,
  ResolveUrlEmbed,
  TransformContext,
} from '../types.js'
import { attr, text } from '../utils/dom.js'
import { readPixels } from '../utils/hints.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import {
  createMarkupEmbedResolver,
  createS9eEmbedResolver,
  createUrlEmbedResolver,
  matchUrl,
} from '../utils/widgets.js'

const provider = 'reddit'

const hosts = ['reddit.com', 'redditmedia.com']

// A removed account's byline links `/user/[deleted]/`, which names nobody.
const deletedAccountNames = ['[deleted]', '%5Bdeleted%5D']

// reddit.com spells an account `u` or `user`, and embed.reddit.com answers only `user`.
const userScopes = ['user', 'u']

// What a permalink names. A post carries a title, a comment does not, and a subreddit names
// neither, so the kind decides which fields the widget can fill.
type RedditTarget = {
  kind: 'post' | 'comment' | 'subreddit'
  // The permalink path the two endpoints share, canonical and without the title slug: the
  // player is `embed.reddit.com/{path}/` and the post is `reddit.com/{path}/`.
  path: string
  publisher: string
}

const parseRedditPath = (value: URL | undefined): Array<string> | undefined => {
  if (!value) {
    return
  }

  return getPathSegments(value)
}

const readScope = (segment: string | undefined): 'r' | 'user' | undefined => {
  if (isAnyOf(segment, 'r')) {
    return 'r'
  }

  if (isAnyOf(segment, userScopes)) {
    return 'user'
  }
}

const parseTarget = (value: URL | undefined): RedditTarget | undefined => {
  const segments = parseRedditPath(value)

  if (!segments) {
    return
  }

  const [segment, name, comments, postId, , commentId] = segments
  const scope = readScope(segment)

  if (!scope || !name) {
    return
  }

  const publisher = scope === 'r' ? `r/${name}` : `u/${name}`

  // A bare profile is not a target: embed.reddit.com/user/{name}/ answers 404.
  // A profile post, /user/{name}/comments/{id}/, renders like any other.
  if (comments === undefined) {
    if (scope !== 'r') {
      return
    }

    return {
      kind: 'subreddit',
      path: `r/${name}`,
      publisher,
    }
  }

  if (!isAnyOf(comments, 'comments') || !postId) {
    return
  }

  // The whole path travels: embed.reddit.com/comments/{id}/ serves the not-found shell.
  // The player ignores the subreddit in the path, the id alone selects the post.
  const post = `${scope}/${name}/comments/${postId}`
  // A sixth segment is the comment the widget quotes, sitting behind the title slug. Reddit
  // writes `/comment/{id}/` in place of that slug on its own permalinks and serves both, so
  // the canonical form is the one minted and the slug itself never travels.
  if (commentId) {
    return { kind: 'comment', path: `${post}/comment/${commentId}`, publisher }
  }

  return { kind: 'post', path: post, publisher }
}

// A profile link, which names the poster and nothing embeddable.
const parseAuthor = (value: string | undefined, context: TransformContext): string | undefined => {
  const [segment, name, rest] =
    parseRedditPath(parseUrlOnHosts(matchUrl(value, context), hosts)) ?? []

  if (
    readScope(segment) !== 'user' ||
    rest !== undefined ||
    !name ||
    isAnyOf(name, deletedAccountNames)
  ) {
    return
  }

  return `u/${name}`
}

const composeEmbed = (
  target: RedditTarget,
  extra: Partial<EmbedResolverResult> = {},
): EmbedResolverResult => {
  return {
    provider,
    id: target.path,
    src: `https://embed.reddit.com/${target.path}/`,
    url: `https://www.reddit.com/${target.path}/`,
    ...extra,
    publisher: target.publisher,
  }
}

// Everything the widget states, read in one pass over its links. The loader embeds the first
// permalink it finds and ignores the rest, so that anchor is the target here too.
const readWidget = (
  element: Element,
  context: TransformContext,
): EmbedResolverResult | undefined => {
  let target: RedditTarget | undefined
  let title: string | undefined
  let author: string | undefined

  for (const anchor of element.querySelectorAll('a[href]')) {
    const href = attr(anchor, 'href')
    const anchorTarget = parseTarget(parseUrlOnHosts(matchUrl(href, context), hosts))

    if (target === undefined) {
      target = anchorTarget
    }

    // A comment widget's first anchor reads "Comment" in the dialog's language, not the title.
    // A comment widget links the comment first and its discussion second, and only the second
    // carries the title.
    if (anchorTarget?.kind === 'post' && title === undefined) {
      title = text(anchor)
    }

    if (author === undefined) {
      author = parseAuthor(href, context)
    }
  }

  if (!target) {
    return
  }

  // Neither `data-embed-created` nor `data-card-created` is the post's date: the loader pushes
  // either into the player's `created` query beside `showedits`, which hides the edits made after
  // the embed code was generated. So both stamp the embed, and neither reaches `date`.

  return composeEmbed(target, { title, author })
}

// Reddit's snippet: a blockquote of links that only the widgets.js loader turns into the card.
// reddit-embed-bq is the current dialog's class, reddit-card the generation before it and
// reddit-embed its comment embed's div. embedly-card names Embedly's card.
export const redditWidgetEmbedResolver = createMarkupEmbedResolver(
  ['.reddit-embed-bq', '.reddit-card', '.reddit-embed'].join(', '),
  readWidget,
)

export const redditResolveEmbed: ResolveUrlEmbed = (url, element) => {
  const target = parseTarget(url)

  if (!target) {
    return
  }

  return composeEmbed(target, { title: attr(element, 'title') })
}

// The embed.reddit.com frame the loader builds, kept by exports that stored the rendered page.
// redditmedia.com redirects to embed.reddit.com path for path.
export const redditIframeEmbedResolver = createUrlEmbedResolver(hosts, redditResolveEmbed)

// A forum's s9e MediaEmbed helper frame, naming the post as `{subreddit}/comments/{id}` in its
// url fragment.
export const redditS9eEmbedResolver = createS9eEmbedResolver('reddit', (fragment) => {
  // biome-ignore lint/plugin/noBareNewUrl: The host is fixed, so this cannot throw.
  const postUrl = new URL(`https://www.reddit.com/r/${fragment}`)

  return redditResolveEmbed(postUrl)
})

// The player reports its height under a `resize.embed` type, first as 0 and then as the rendered
// value once the post is in, so the first message reads as nothing.
export const readRedditHeight = (data: unknown): number | undefined => {
  if (!isPlainObject(data) || data.type !== 'resize.embed') {
    return
  }

  return readPixels(data.data)
}

export const redditRenderHint: EmbedRenderHint = {
  provider,
  origin: 'https://embed.reddit.com',
  readHeight: readRedditHeight,
}
