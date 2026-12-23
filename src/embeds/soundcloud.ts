import {
  composeQuery,
  getPathSegments,
  getQueryParam,
  isAnyOf,
  isHostOf,
  type MatchedUrl,
  type Nullish,
  parseMatchedUrl,
  toMap,
  trimObject,
} from 'trousse'
import type {
  Companions,
  EmbedRenderHint,
  EmbedResolverResult,
  FieldCleaner,
  ResolveUrlEmbed,
  TransformContext,
} from '../types.js'
import {
  attr,
  collectParagraphs,
  findNextContentSibling,
  isElement,
  jsonAttr,
  text,
} from '../utils/dom.js'
import {
  getUrlHooks,
  isFileName,
  parseUrlOnHosts,
  placeholderBaseUrl,
  wordOrHyphenRegex,
} from '../utils/urls.js'
import {
  createUrlEmbedResolver,
  matchNestedUrl,
  matchUrl,
  parseWrittenUrlOnHosts,
  readWrittenCarrierUrl,
  resolveNestedUrl,
} from '../utils/widgets.js'

const provider = 'soundcloud'

// api.soundcloud.com/{kind}/{id}, the id optionally spelled as the URN soundcloud:{kind}:{id}.
// The colons arrive percent-encoded because the whole reference is itself a query value. The
// widget resolves an `api-v2` reference to the same track as an `api` one.
// The id is read in the alphabet SoundCloud's API returns it in, digits, so it ends at the first
// character outside them: `/tracks/1857599997color=%23ff5500` names track 1857599997.
const referenceRegex =
  /api(?:-v2)?\.soundcloud\.com\/(tracks|playlists|users)\/(?:soundcloud(?::|%3A)\w+(?::|%3A))?(\d+)/i

// The widget is the only part of SoundCloud that can be framed: the site itself answers
// `x-frame-options: SAMEORIGIN`, so a carrier pointing straight at a track page shows nothing.
// The widget takes a page url in place of a reference, which is what makes the repair possible.
const widgetPlayerUrl = 'https://w.soundcloud.com/player/'

// The item's url, then a private item's `secret_token` and a list's `start_track`. The colours,
// the tabs, the visual layout and autoplay are the publisher's look and are left out.
const composeWidgetUrl = (target: string, secretToken?: string, startTrack?: string): string => {
  const params = trimObject({ url: target, secret_token: secretToken, start_track: startTrack })

  return `${widgetPlayerUrl}${composeQuery(params)}`
}

// A private item's token sits beside `url=` or inside the url it names.
const readQueryToken = (url: URL | undefined, inner: Nullish<MatchedUrl>): string | undefined => {
  const token = getQueryParam(url, 'secret_token')

  if (token) {
    return token
  }

  if (!inner) {
    return
  }

  return getQueryParam(parseMatchedUrl(inner, placeholderBaseUrl), 'secret_token')
}

// spotlight and groups answer 410, but the platform still holds them and no track takes the slug.
// These second segments are the user's own tabs, and each answers with the profile.
const userCollectionSegments = [
  'albums',
  'comments',
  'favorites',
  'followers',
  'following',
  'groups',
  'likes',
  'popular-tracks',
  'reposts',
  'spotlight',
  'tracks',
]

// `feeds.soundcloud.com/stream/{trackId}-{slug}.mp3` is the episode audio, and it is named after
// the track it belongs to, so an enclosure carrying it still names a player.
const streamPathRegex = /^\/stream\/(\d+)-/i

// SoundCloud keeps these first segments for its own sections, so none of them can be a permalink:
// `soundcloud.com/tags/{tag}` names no track. A word that reads like a section is not one either,
// since `soundcloud.com/library` is somebody's account.
const sitePathSegments = [
  'charts',
  'discover',
  'feed',
  'imprint',
  'messages',
  'notifications',
  'pages',
  'people',
  'search',
  'settings',
  'signin',
  'stations',
  'stream',
  'tags',
  'upload',
  'you',
]

// A page url names its kind by shape: one segment is the user, `sets` marks a playlist, and a
// second segment is otherwise the track.
const readPageKind = (segments: Array<string>): string | undefined => {
  // A permalink admits letters, digits, dashes and underscores and no dot at all, so a segment
  // outside that names a file or another page of the site.
  if (!segments.every((segment) => wordOrHyphenRegex.test(segment))) {
    return
  }

  const [user, trackOrCollection] = segments

  if (isAnyOf(user, sitePathSegments)) {
    return
  }

  if (segments.length === 1) {
    return 'users'
  }

  if (isAnyOf(trackOrCollection, 'sets')) {
    return 'playlists'
  }

  if (segments.length === 2) {
    return isAnyOf(trackOrCollection, userCollectionSegments) ? 'users' : 'tracks'
  }
}

// A private item's share url carries its token as a path segment, which the widget refuses:
// there it is a `secret_token` parameter of its own.
const secretTokenRegex = /^s-\w+$/

// Any other subdomain is not a page: w.soundcloud.com/player would parse as a user named player.
// `api` and `api-v2` carry the track references, `player` served the Flash swf, and `w` is the
// widget.
const pageHostRegex = /^(?:www\.|m\.)?soundcloud\.com$/

// `player.soundcloud.com` has no DNS record at all (2026-09-06), so a carrier still pointing at
// `player.swf` frames a host that cannot answer. It takes the same `url=` value the widget does,
// so what it names survives and moving that value onto the widget repairs the whole embed.
const flashPlayerHostRegex = /^player\./

// `on.soundcloud.com/{code}` is the share shortener, and `soundcloud.com/{code}` does not exist.
const shortLinkHostRegex = /^on\./

// The classic player is a bar for a single track and a scrolling list for anything holding
// several. These are the heights SoundCloud's own embed config carries per player.
const classicPlayerHeights = toMap({
  tracks: 166,
  playlists: 450,
  users: 450,
})

// Any carrier, because the Flash player shipped the same `url=` reference on an `<embed>` and an
// `<object>`: `player.soundcloud.com/player.swf?url=api.soundcloud.com/tracks/{id}`. The host
// check the factory applies is what narrows it, so no player path is spelled in a selector.
const hosts = ['soundcloud.com']

const pageDepth = (anchor: Element | undefined, context: TransformContext | undefined): number => {
  const page = parseUrlOnHosts(matchUrl(attr(anchor, 'href'), context), hosts)

  return page ? getPathSegments(page).length : 0
}

type SubstackTrackAttributes = {
  title?: string
  description?: string
  thumbnail_url?: string
  author_name?: string
  targetUrl?: string
}

// Substack renders a track as an iframe inside its own wrapper, whose `data-attrs` JSON carries
// the title, the description, the artwork, the artist and the track page as `targetUrl`.
const readSubstackTrack = (element: Nullish<Element>): Partial<EmbedResolverResult> | undefined => {
  const wrapper = element?.closest('[data-component-name="SoundcloudToDOM"]')
  const attributes = jsonAttr<SubstackTrackAttributes>(wrapper, 'data-attrs')

  if (!attributes) {
    return
  }

  // A blank field would ride through Object.assign and erase the title the iframe stated.
  return trimObject(
    {
      title: attributes.title,
      description: attributes.description,
      thumbnail: attributes.thumbnail_url,
      author: attributes.author_name,
      url: attributes.targetUrl,
    },
    { keep: Boolean },
  )
}

// The credit line the share snippet writes after the frame: the element that follows it past
// whitespace and breaks, or the loose run of text and anchors that element starts.
const readCreditLine = (element: Element): Array<ChildNode> => {
  const next = findNextContentSibling(element)

  if (!isElement(next)) {
    return []
  }

  const container = next.parentElement

  if (!container || container.localName === 'p') {
    return [next]
  }

  const run = collectParagraphs(container).find((paragraph) => paragraph.includes(next))

  if (!run || run.includes(element)) {
    return [next]
  }

  return run
}

// Answers whether a url is SoundCloud's feed stream, the episode file named after its track.
export const isSoundcloudStream = (url: string, context: TransformContext): boolean => {
  const parsed = parseUrlOnHosts(matchUrl(url, context), hosts)

  return streamPathRegex.test(parsed?.pathname ?? '')
}

// SoundCloud's widget iframe, the dead Flash player and a framed track page answering SAMEORIGIN.
const soundcloudResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  const inner = getQueryParam(url, 'url')
  const matchedInner = matchNestedUrl(inner, url, context)
  const reference = referenceRegex.exec(matchedInner ?? '')
  const referenceKind = reference?.[1]
  const streamTrackId = streamPathRegex.exec(url.pathname)?.[1]
  const queryToken = readQueryToken(url, matchedInner)
  const startTrack = getQueryParam(url, 'start_track')
  const result: EmbedResolverResult & Companions = {
    provider,
    src: readWrittenCarrierUrl(url, element),
  }

  if (reference) {
    result.id = `${referenceKind}/${reference[2]}`
    result.src = composeWidgetUrl(
      `https://api.soundcloud.com/${referenceKind}/${reference[2]}`,
      queryToken,
      startTrack,
    )
  } else if (streamTrackId) {
    // A track page is addressed by handle and slug, and the id does not yield either:
    // `soundcloud.com/tracks/{id}` redirects to a genre chart.
    result.id = `tracks/${streamTrackId}`
    result.src = composeWidgetUrl(`https://api.soundcloud.com/tracks/${streamTrackId}`)
  }

  // What the carrier names when it holds no reference: the page itself, either inside the
  // widget's `url=` or as the whole src. A page states its kind in the path, which is enough to
  // size the player and to give the placeholder a url a reader can follow.
  const named = inner
    ? parseWrittenUrlOnHosts(resolveNestedUrl(inner, url, context), matchedInner, hosts)
    : url
  const page = reference || streamTrackId ? undefined : parseUrlOnHosts(named, hosts)
  const shortLink = page && isHostOf(page, shortLinkHostRegex) ? page : undefined
  const pageSegments = page && isHostOf(page, pageHostRegex) ? getPathSegments(page) : []
  const secretToken = pageSegments.find((segment) => secretTokenRegex.test(segment))
  const permalink = pageSegments.filter((segment) => segment !== secretToken)
  const pageKind = readPageKind(permalink)

  if (pageKind) {
    result.id = permalink.join('/')
    result.url = `https://soundcloud.com/${result.id}`
    // A share link's `#t=` is where playback starts, so it rides on the page the widget names.
    result.src = composeWidgetUrl(
      `${result.url}${page?.hash ?? ''}`,
      secretToken ?? queryToken,
      startTrack,
    )
  } else if (shortLink) {
    result.src = composeWidgetUrl(shortLink.href, queryToken, startTrack)
  } else if (inner && !reference) {
    // A widget naming something the resolver does not read keeps that value in the same spelling.
    result.src = composeWidgetUrl(getUrlHooks(context).repairUrl(inner), queryToken, startTrack)
  }

  if (isHostOf(url, flashPlayerHostRegex) && !inner) {
    return
  }

  if (!result.id && !pageKind && isFileName(url.pathname)) {
    return
  }

  // A kind the carrier does not name, such as a share link's, gets the single-track bar, which
  // the classic player draws for a list too.
  result.height =
    classicPlayerHeights.get(
      referenceKind?.toLowerCase() ?? (streamTrackId && 'tracks') ?? pageKind ?? '',
    ) ?? classicPlayerHeights.get('tracks')

  const title = attr(element, 'title')

  if (title) {
    result.title = title
  }

  Object.assign(result, readSubstackTrack(element))

  // Both anchors are permalinks, so they are matched on the page hosts: a substring of the href
  // takes `evil.test/soundcloud.com/b` for the track page, and two of those write the author,
  // the title and the url before the block is deleted.
  const credit = element ? readCreditLine(element) : []
  const links = credit.flatMap((node) => {
    if (!isElement(node)) {
      return []
    }

    return node.matches('a[href]') ? [node] : Array.from(node.querySelectorAll('a[href]'))
  })
  const anchors = links.filter((anchor) => {
    const page = parseUrlOnHosts(matchUrl(attr(anchor, 'href'), context), hosts)

    return page && isHostOf(page, pageHostRegex)
  })

  // The Copy embed snippet ships a sibling div, `{artist} · {track}`, and the Flash snippet a
  // span, `{track} by {artist}`. The track page sits deeper than the artist page, which tells
  // the two apart in either order. Anything else is not a share snippet and stays untouched.
  const [artist, track] = anchors.toSorted((a, b) => pageDepth(a, context) - pageDepth(b, context))

  if (anchors.length === 2 && pageDepth(artist, context) < pageDepth(track, context)) {
    result.author = text(artist)
    result.title = text(track) ?? result.title
    result.url = attr(track, 'href')

    result.companions = credit
  }

  return result
}

export const soundcloudEmbedResolver = createUrlEmbedResolver(hosts, soundcloudResolveEmbed)

export const soundcloudFieldCleaners: Array<FieldCleaner> = [
  { provider, field: 'title', drop: 'soundcloud' },
  // A copied YouTube snippet with the src swapped.
  { provider, field: 'title', drop: 'YouTube video player' },
]

// Starts playback on the click that loads the widget.
export const soundcloudRenderHint: EmbedRenderHint = {
  provider,
  autoplayParams: { auto_play: 'true' },
}
