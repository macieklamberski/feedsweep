import { encodePathSegment } from 'trousse'
import type { EmbedResolverResult, ResolveUrlEmbed, TransformContext } from '../types.js'
import { attr, collectParagraphs, find, text, textNode } from '../utils/dom.js'
import { readEmojiText } from '../utils/emojis.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import {
  atUsername,
  createMarkupEmbedResolver,
  createS9eEmbedResolver,
  createUrlEmbedResolver,
  matchUrl,
  readWrittenCarrierUrl,
} from '../utils/widgets.js'

const provider = 'tiktok'

const hosts = ['tiktok.com']

// Every player url TikTok has issued frames the clip by its numeric id: `/embed/{id}` and
// `/embed/v2/{id}` from the oEmbed loader's eras, `/player/v1/{id}` from the current player.
// All three still serve (probed 2026-08-15; both embed paths answer 400 on a fabricated id).
const playerPathRegex = /^\/(?:embed(?:\/v2)?|player\/v1)\/(\d+)\/?$/i

// A watch url names the clip's owner and the clip: `/@handle/video/{id}`. Sanitized copies
// sometimes keep only the `/video/{id}` half, so the handle is optional.
const watchPathRegex = /^(?:\/@([^/]+))?\/video\/(\d+)\/?$/i

const sizes = {
  // Not a 9/16 ratio: the frame stays 738 tall at any width, and the ratio asks 1778 at 1000.
  // The clip is letterboxed inside a frame whose header, caption, sound row and action rail set
  // the height. TikTok's own oEmbed answers 739 for the same clip.
  video: { height: 738 },
  profile: { height: 478 },
}

type Clip = { handle?: string; videoId?: string }

const readWatchUrl = (parsed: URL | undefined): Clip => {
  if (!parsed) {
    return {}
  }

  const [, handle, videoId] = watchPathRegex.exec(parsed.pathname) ?? []

  return { handle, videoId }
}

// A profile url and nothing else: `/@handle`, with no video segment after it.
const profilePathRegex = /^\/@([^/]+)\/?$/

// The account's opaque id, which TikTok writes where a handle goes.
const secUidPrefix = 'MS4wLjABAAAA'

const readProfileHandle = (
  anchor: Element | undefined,
  context: TransformContext,
): string | undefined => {
  return profilePathRegex.exec(
    parseUrlOnHosts(matchUrl(attr(anchor, 'href'), context), hosts)?.pathname ?? '',
  )?.[1]
}

const resolveClip = (
  element: Element,
  context: TransformContext,
): EmbedResolverResult | undefined => {
  const declared = attr(element, 'data-video-id')
  const cite = matchUrl(attr(element, 'cite'), context)
  const cited = readWatchUrl(parseUrlOnHosts(cite, hosts))

  let linked: Clip = {}

  for (const anchor of element.querySelectorAll('a[href]')) {
    const href = attr(anchor, 'href')
    const clip = readWatchUrl(parseUrlOnHosts(matchUrl(href, context), hosts))

    if (clip.videoId) {
      linked = clip
      break
    }
  }

  // Sanitizers empty or strip `data-video-id` while leaving the cite or a caption link intact.
  const videoId = declared ?? cited.videoId ?? linked.videoId

  if (!videoId) {
    return
  }

  // The declared id comes out of its attribute decoded, and it goes into a path.
  const segment = encodePathSegment(videoId)

  const profile = find(element, 'section a[href]', (anchor) => !!readProfileHandle(anchor, context))
  const byline = text(profile)
  const profileHandle = readProfileHandle(profile, context)
  // Where the link holds a secUid, the account name survives only in the link's `title`, as
  // `@{name}`, which is not always the handle.
  const author = profileHandle?.startsWith(secUidPrefix) ? attr(profile, 'title') : profileHandle
  // The snippet's caption is a <p> in the section, or a loose text run where a copy dropped it.
  const caption = collectParagraphs(element)
    .filter((paragraph) => Boolean(paragraph[0]?.parentElement?.closest('section')))
    .map((paragraph) => readEmojiText(paragraph))
    .find((value) => Boolean(value && value !== byline && !value.startsWith('♬')))

  // A handle read from a path is already a segment.
  const handle = cited.handle ?? linked.handle ?? profileHandle

  // The watch page is the path the id already spells, so it is mintable from the same two halves
  // wherever a handle survives: a blockquote whose only source is a body anchor names both. The
  // cite comes first where it still names the clip, since that is the url the publisher wrote.
  const watchPath = handle ? `@${handle}/video/${segment}` : undefined

  return {
    provider,
    // TikTok's oEmbed endpoint takes the watch url, which needs the handle beside the video id.
    id: watchPath ?? videoId,
    src: `https://www.tiktok.com/embed/v2/${segment}`,
    // A sanitized cite is truncated to the bare host, which links nothing worth keeping.
    url: cited.videoId ? attr(element, 'cite') : watchPath && `https://www.tiktok.com/${watchPath}`,
    description: caption,
    author: author ? atUsername(author) : undefined,
    ...sizes.video,
  }
}

// The account a blockquote names, from `data-unique-id` where the creator widget declares it,
// otherwise from the profile anchor, the only source the half-encoded shape keeps. The attribute
// comes out decoded, and the anchor's path is already a segment.
const readHandle = (
  element: Element,
  context: TransformContext,
): { handle: string; segment: string } | undefined => {
  const declared = attr(element, 'data-unique-id')

  if (declared) {
    return { handle: declared, segment: encodePathSegment(declared) }
  }

  for (const anchor of element.querySelectorAll('a[href]')) {
    const handle = readProfileHandle(anchor, context)

    if (handle) {
      return { handle, segment: handle }
    }
  }
}

const resolveAccount = (
  element: Element,
  context: TransformContext,
): EmbedResolverResult | undefined => {
  const account = readHandle(element, context)

  if (!account) {
    return
  }

  const { handle, segment } = account

  const cite = matchUrl(attr(element, 'cite'), context)
  const isCitedProfile = Boolean(cite && parseUrlOnHosts(cite, hosts))

  return {
    provider,
    id: atUsername(handle),
    src: `https://www.tiktok.com/embed/@${segment}`,
    url: isCitedProfile ? attr(element, 'cite') : `https://www.tiktok.com/@${segment}`,
    ...sizes.profile,
    description: textNode(element),
    author: atUsername(handle),
  }
}

// TikTok's oEmbed blockquote: caption and hashtag anchors that only embed.js turns into a player.
export const tiktokBlockquoteEmbedResolver = createMarkupEmbedResolver(
  'blockquote.tiktok-embed',
  (element, context) => resolveClip(element, context) ?? resolveAccount(element, context),
)

// A post has no name: its words go to `description`, and the frame's title is not read.
export const tiktokResolveEmbed: ResolveUrlEmbed = (url, element) => {
  const playerId = playerPathRegex.exec(url.pathname)?.[1]

  if (playerId) {
    return {
      provider,
      id: playerId,
      src: `https://www.tiktok.com/embed/v2/${playerId}`,
      ...sizes.video,
    }
  }

  const { handle, videoId } = readWatchUrl(url)

  if (!videoId) {
    return
  }

  return {
    provider,
    id: handle ? `@${handle}/video/${videoId}` : videoId,
    src: `https://www.tiktok.com/embed/v2/${videoId}`,
    url: readWrittenCarrierUrl(url, element),
    ...sizes.video,
  }
}

// A pasted TikTok player iframe, or a frame of the watch page, which refuses framing.
export const tiktokIframeEmbedResolver = createUrlEmbedResolver(hosts, tiktokResolveEmbed)

// A forum's s9e MediaEmbed helper frame, naming the clip id in its url fragment.
export const tiktokS9eEmbedResolver = createS9eEmbedResolver('tiktok', (videoId) => {
  // biome-ignore lint/plugin/noBareNewUrl: The host is fixed, so this cannot throw.
  const playerUrl = new URL(`https://www.tiktok.com/embed/v2/${encodePathSegment(videoId)}`)

  return tiktokResolveEmbed(playerUrl)
})

// MetaSlider Pro's TikTok slide: a poster image that only the plugin's script swaps for the player.
export const tiktokMetasliderEmbedResolver = createMarkupEmbedResolver(
  'li.ms-tiktok div.tiktok[data-video-id]',
  (element, context) => {
    const videoId = attr(element, 'data-video-id')

    if (!videoId) {
      return
    }

    // The id comes out of its attribute decoded, and it goes into a path.
    const segment = encodePathSegment(videoId)

    const cite = matchUrl(attr(element, 'data-cite'), context)
    const { handle } = readWatchUrl(parseUrlOnHosts(cite, hosts))
    const watchPath = handle ? `@${handle}/video/${segment}` : undefined

    return {
      provider,
      id: watchPath ?? videoId,
      src: `https://www.tiktok.com/embed/v2/${segment}`,
      url: watchPath ? `https://www.tiktok.com/${watchPath}` : undefined,
      thumbnail: attr(find(element, 'img.msDefaultImage'), 'src'),
      ...sizes.video,
    }
  },
)
