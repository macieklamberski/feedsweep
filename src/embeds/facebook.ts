import {
  coerceNumber,
  composeQuery,
  endsWithAnyOf,
  getPathSegments,
  getQueryParam,
  isAnyOf,
  isHostOrSubdomainOf,
  isString,
  type Nullish,
  trimObject,
} from 'trousse'
import type {
  EmbedRenderHint,
  EmbedResolverResult,
  ResolveUrlEmbed,
  TransformContext,
} from '../types.js'
import { attr, collectParagraphs, find, flashVar } from '../utils/dom.js'
import { readEmojiText } from '../utils/emojis.js'
import { readPixels } from '../utils/hints.js'
import { digitsRegex, parseUrlOnHosts } from '../utils/urls.js'
import {
  createMarkupEmbedResolver,
  createS9eEmbedResolver,
  createUrlEmbedResolver,
  matchNestedUrl,
  matchUrl,
  parseWrittenUrlOnHosts,
  readWrittenCarrierUrl,
  resolveNestedUrl,
} from '../utils/widgets.js'

const provider = 'facebook'

// `fb.watch` is the short-link host the mobile app hands out, found inside both widget divs.
// Posts live on the apex and on `web.`, `m.` and `business.` alike.
const hosts = ['facebook.com', 'fb.watch']

// The page's own username, `facebook.com/{username}/`.
const readPageUsername = (
  anchor: Nullish<Element>,
  context: TransformContext,
): string | undefined => {
  const page = parseUrlOnHosts(matchUrl(attr(anchor, 'href'), context), hosts)

  if (!page) {
    return
  }

  const segments = getPathSegments(page)
  const [username] = segments

  // A page named by its numeric id, `profile.php?id={id}`, has no username.
  if (segments.length !== 1 || isAnyOf(username, 'profile.php')) {
    return
  }

  return username
}

// The embed dialog ships the post text, the page and the date in a fallback `<blockquote cite>`
// that renders when the SDK never loads. The shape is fixed: a caption paragraph, then
// "Posted by {page} on {date}" as two anchors, whose text is localised.
const readFallback = (
  blockquote: Nullish<Element>,
  context: TransformContext,
): Partial<EmbedResolverResult> => {
  if (!blockquote) {
    return {}
  }

  const [caption] = collectParagraphs(blockquote)
  const description = readEmojiText(caption)
  const anchors = Array.from(blockquote.querySelectorAll('a'))

  if (anchors.length !== 2) {
    return { description }
  }

  return { description, author: readPageUsername(anchors[0], context) }
}

const fallbackSelector = '.fb-xfbml-parse-ignore blockquote, blockquote.fb-xfbml-parse-ignore'

const readDigits = (value: string | undefined): string | undefined => {
  if (!value || !digitsRegex.test(value)) {
    return
  }

  return value
}

// The video id behind a watch page's `v`, a reel's segment or the last numeric segment after
// `videos`, since `/{page}/videos/{slug}/{id}/` and `/videos/vb.{n}/{id}/` put another segment
// first. An `fb.watch` short link names no id offline.
const readVideoId = (url: URL): string | undefined => {
  if (!isHostOrSubdomainOf(url, 'facebook.com')) {
    return
  }

  const [route, reelIdOrSection, ...trailing] = getPathSegments(url)

  if (isWatchPage(url)) {
    return readDigits(getQueryParam(url, 'v'))
  }

  if (isAnyOf(route, 'reel')) {
    return readDigits(reelIdOrSection)
  }

  if (isAnyOf(reelIdOrSection, 'videos')) {
    return trailing.reverse().find((segment) => digitsRegex.test(segment))
  }
}

const composePluginUrl = (plugin: string, href: string, t?: string): string => {
  return `https://www.facebook.com/plugins/${plugin}.php${composeQuery(trimObject({ href, t }))}`
}

// Every carrier resolves to a plugin url built around the page it names, which is the only form
// Facebook frames. The page is also the canonical url, so a carrier that wrote it another way
// states its own in `extra`. `t`, where a video starts, is kept as the carrier wrote it.
const composePluginEmbed = (
  plugin: string,
  page: URL,
  extra: Partial<EmbedResolverResult>,
  t?: string,
): EmbedResolverResult => {
  const videoId = readVideoId(page)
  // A video enriches from its id: Facebook's video oEmbed takes `video.php?v={id}`, and the
  // watch url stays the `url`, since `video.php` sends an anonymous visitor to the login page.
  const videoKey = videoId && `https://www.facebook.com/video.php${composeQuery({ v: videoId })}`

  return {
    provider,
    id: videoKey ?? page.href,
    src: composePluginUrl(plugin, page.href, t),
    url: page.href,
    ratio: plugin === 'video' ? '16/9' : undefined,
    ...extra,
  }
}

// Whole labels and segments, not `\b`: `reel-big-fish` and `video.game.news` are page names.
// A video, reel or watch path, or the fb.watch short host, is the video player.
const videoUrlRegex = /(?:^|[/.])(?:videos?|reel|watch)(?:\/|$)/i

const readPlugin = (url: URL, fallback: string): string => {
  return videoUrlRegex.test(url.hostname + url.pathname) ? 'video' : fallback
}

const extractEmbed = (
  element: Element,
  context: TransformContext,
  plugin: string,
  attribute = 'data-href',
): EmbedResolverResult | undefined => {
  const href = attr(element, attribute)
  const parsed = parseWrittenUrlOnHosts(href, matchUrl(href, context), hosts)

  if (!parsed) {
    return
  }

  const fallback = readFallback(find(element, fallbackSelector), context)

  return composePluginEmbed(readPlugin(parsed, plugin), parsed, { url: href, ...fallback })
}

// Facebook's SDK div for a post or a video, empty until a script feeds strip builds the widget.
export const facebookWidgetEmbedResolver = createMarkupEmbedResolver(
  'div.fb-post[data-href], div.fb-video[data-href]',
  (element, context) => {
    return extractEmbed(element, context, element.classList.contains('fb-post') ? 'post' : 'video')
  },
)

// The pre-SDK <fb:post> tag: an empty element carrying only the url in its href.
export const facebookXfbmlEmbedResolver = createMarkupEmbedResolver(
  'fb\\:post[href]',
  (element, context) => {
    return extractEmbed(element, context, 'post', 'href')
  },
)

// The <amp-facebook> component, empty without the AMP runtime.
export const facebookAmpEmbedResolver = createMarkupEmbedResolver(
  'amp-facebook[data-href]',
  (element, context) => {
    const embedAs = attr(element, 'data-embed-as')

    // A comment embed quotes one comment, and Facebook no longer serves it: `comment_embed.php`
    // answers 404 for every comment while `post.php` serves the same post, so no player exists.
    if (isAnyOf(embedAs, 'comment')) {
      return
    }

    return extractEmbed(element, context, isAnyOf(embedAs, 'video') ? 'video' : 'post')
  },
)

// `/plugins/post.php` or `/plugins/video.php`, with or without a Graph API version in front.
// Older SDKs prefixed their Graph API version, and those urls still serve the same plugin.
const pluginPathRegex = /^(?:\/v\d+(?:\.\d+)?)?\/plugins\/(?:post|video)\.php$/i
// The Flash player from older posts, naming its video in the path. Facebook answers it with 400.
const flashVideoPathRegex = /^\/v\/([^/]+)$/i

// `/reel/{id}`, `/{page}/posts/{id}` or `/{page}/videos/{id}`.
// `/{page}/posts/` and `/{page}/videos/` with nothing after them are the page's listing tabs.
const contentPathRegex = /^\/(?:reel\/[^/]+|[^/]+\/(?:posts|videos)\/[^/]+)/i

// The bare `/watch` hub is Facebook's video front page, where every visitor sees something else.
const watchPathRegex = /^\/watch\/?$/i

// A page's own root, `/{page}/`, which the Page plugin's fallback cites. `/watch/`, `/photo/`
// and a `.php` route such as `permalink.php` name a post or a video in their query.
const pageRootPathRegex = /^\/(?!(?:watch|photo)\/?$|[^/]*\.php$)[^/]*\/?$/i

const isWatchPage = (url: URL): boolean => {
  return watchPathRegex.test(url.pathname) && Boolean(getQueryParam(url, 'v'))
}

// The watch page plays a video named by its id alone.
const composeWatchUrl = (videoId: string): string => {
  return `https://www.facebook.com/watch/${composeQuery({ v: videoId })}`
}

export const composeEmbedUrl = (videoId: string): string => {
  return composePluginUrl('video', composeWatchUrl(videoId))
}

// A legacy player names only the video id, which the watch page plays.
const composeWatchEmbed = (videoId: string): EmbedResolverResult => {
  // biome-ignore lint/plugin/noBareNewUrl: The host is fixed, so this cannot throw.
  return composePluginEmbed('video', new URL(composeWatchUrl(videoId)), {})
}

// A post has no name: its words go to `description`, and the frame titles itself
// `fb:post Facebook Social Plugin`.
export const facebookResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  // The pre-plugins video frame from old posts, naming its video in `video_id`.
  if (isAnyOf(url.pathname, '/video/embed')) {
    const videoId = getQueryParam(url, 'video_id')

    if (!videoId) {
      return
    }

    return composeWatchEmbed(videoId)
  }

  // `fb.watch/v/{code}` is a short link to another id, so the route is read on facebook.com only.
  if (isHostOrSubdomainOf(url, 'facebook.com')) {
    const flashVideoId = flashVideoPathRegex.exec(url.pathname)?.[1]

    if (flashVideoId) {
      return composeWatchEmbed(flashVideoId)
    }
  }

  if (contentPathRegex.test(url.pathname) || isWatchPage(url)) {
    return composePluginEmbed(readPlugin(url, 'post'), url, {
      url: readWrittenCarrierUrl(url, element),
    })
  }

  if (!pluginPathRegex.test(url.pathname)) {
    return
  }

  const href = getQueryParam(url, 'href')
  const pageUrl = resolveNestedUrl(href, url, context)
  const target = parseWrittenUrlOnHosts(pageUrl, matchNestedUrl(href, url, context), hosts)

  if (!target) {
    return
  }

  // The plugin is rebuilt around the href it names. The caption toggle, the size the dialog wrote,
  // the app id and a Graph API version in the path are the look.
  const plugin = endsWithAnyOf(url.pathname, '/video.php') ? 'video' : 'post'

  return composePluginEmbed(plugin, target, { url: pageUrl }, getQueryParam(url, 't'))
}

// Facebook's plugin iframe, or a pasted post, video or watch page, which x-frame-options blanks.
export const facebookIframeEmbedResolver = createUrlEmbedResolver(hosts, facebookResolveEmbed)

// The Flash player before `/v/`, `/swf/mvp.swf` on Facebook's static hosts, naming its video in
// flashvars `video_id`. The share player names only a file and stays unresolved.
const facebookFlashResolveEmbed: ResolveUrlEmbed = (url, element) => {
  const videoId = flashVar(element, 'video_id')

  if (!isAnyOf(url.pathname, '/swf/mvp.swf') || !videoId) {
    return
  }

  return {
    ...composeWatchEmbed(videoId),
    title: flashVar(element, 'video_title'),
    author: flashVar(element, 'video_owner_name'),
    duration: coerceNumber(flashVar(element, 'video_seconds')),
  }
}

export const facebookFlashEmbedResolver = createUrlEmbedResolver(
  ['static.ak.facebook.com', 'static.ak.fbcdn.net'],
  facebookFlashResolveEmbed,
)

// The helper frame's fragment spells the content four ways: `{page}/posts/{id}` or
// `{page}/videos/{id}`, `{page}/{id}`, a numeric id behind a kind letter or word such as `p{id}`
// or `video{id}`, and a bare numeric id. Each spelling captures page, kind and id in that order.
const s9eFragmentRegexes = [
  /^([.\w]+)\/([prv])\w*\/(\w+)$/i,
  /^([.\w]+)\/()(\w+)$/,
  /^()([prv])(?:ideo|ost)?(\d+)$/i,
  /^()()(\d+)$/,
]

// A bare id names no page, and the helper frames it under a placeholder page name, which
// Facebook's plugin resolves to the post all the same.
const s9ePlaceholderPage = 'Bob'

// `v` for a video and `r` for a reel play on the watch page. `p` and no kind are a post.
const s9eWatchKindRegex = /[rv]/i

// A forum's s9e MediaEmbed helper frame, naming a post or a video in its url fragment.
export const facebookS9eEmbedResolver = createS9eEmbedResolver('facebook', (fragment) => {
  const match = s9eFragmentRegexes.map((regex) => regex.exec(fragment)).find(Boolean)

  if (!match) {
    return
  }

  const [, page, kind, id] = match
  const href = s9eWatchKindRegex.test(kind)
    ? `https://www.facebook.com/watch/${composeQuery({ v: id })}`
    : `https://www.facebook.com/${page || s9ePlaceholderPage}/posts/${id}`

  // biome-ignore lint/plugin/noBareNewUrl: The host is fixed, so this cannot throw.
  return facebookResolveEmbed(new URL(href))
})

// The embed dialog's fallback blockquote, kept by the publisher without its widget div.
export const facebookBlockquoteEmbedResolver = createMarkupEmbedResolver(
  fallbackSelector,
  (element, context) => {
    const cite = attr(element, 'cite')
    const parsed = parseUrlOnHosts(matchUrl(cite, context), hosts)

    if (!parsed) {
      return
    }

    // The post plugin answers a page with "This Facebook post is no longer available", and the
    // fallback's link to the page is all the Page plugin leaves. An fb.watch path is a short link.
    if (isHostOrSubdomainOf(parsed, 'facebook.com') && pageRootPathRegex.test(parsed.pathname)) {
      return
    }

    return composePluginEmbed(readPlugin(parsed, 'post'), parsed, {
      url: cite,
      ...readFallback(element, context),
    })
  },
)

// The post plugin posts its rendered height as a query string,
// `type=resize&cb=&width=500&height=421`, and only when its url carries the SDK's `sdk` flag and a
// `channel`. The video plugin posts nothing.
export const readFacebookHeight = (data: unknown): number | undefined => {
  if (!isString(data)) {
    return
  }

  if (getQueryParam(data, 'type') !== 'resize') {
    return
  }

  return readPixels(getQueryParam(data, 'height'))
}

export const facebookRenderHint: EmbedRenderHint = {
  provider,
  origin: 'https://www.facebook.com',
  params: {
    sdk: 'joey',
    channel: 'https://staticxx.facebook.com/x/connect/xd_arbiter/?version=46',
  },
  readHeight: readFacebookHeight,
}
