import { encodePathSegment, getPathSegments, isAnyOf } from 'trousse'
import type { EmbedResolverResult, ResolveUrlEmbed, TransformContext } from '../types.js'
import { attr, setInnerHtml, text } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'yandexmusic'

// `music.yandex.by` is an alias of `.ru`, and `music.yandex.ua` no longer resolves.
const hosts = ['music.yandex.ru', 'music.yandex.by', 'music.yandex.com', 'music.yandex.ua']

// The heights the share dialog writes: the track card, and the album or playlist card with its
// scrolling track list. Both players fill whatever width they get.
const sizes = {
  track: { height: 244 },
  list: { height: 556 },
}

type YandexMusicItem =
  | { kind: 'track'; track: string; album?: string }
  | { kind: 'album'; album: string }
  | { kind: 'playlist'; owner: string; playlist: string }

// The player's own reader of its route, in its iframe bundle, takes `track/{track}/{album}`,
// `track/{track}:{album}`, `album/{album}`, `album/{album}/track/{track}` and
// `playlist/{owner}/{kind}`, and ignores the color and layout segments the old share dialog wrote
// after them.
const readRoute = (route: Array<string>): YandexMusicItem | undefined => {
  const [kind, first, second, third] = route

  if (isAnyOf(kind, 'track') && first) {
    const [track, album] = first.split(':')

    if (!track) {
      return
    }

    return {
      kind: 'track',
      track,
      album: album || second,
    }
  }

  if (isAnyOf(kind, 'album') && first) {
    if (isAnyOf(second, 'track') && third) {
      return {
        kind: 'track',
        track: third,
        album: first,
      }
    }

    return {
      kind: 'album',
      album: first,
    }
  }

  if (isAnyOf(kind, 'playlist') && first && second) {
    return {
      kind: 'playlist',
      owner: first,
      playlist: second,
    }
  }
}

const readYandexMusicItem = (url: URL): YandexMusicItem | undefined => {
  const [route, ...rest] = getPathSegments(url)

  // The retired Flash player, `/embed/{track}/track.swf`.
  if (isAnyOf(route, 'embed')) {
    const [track, file] = rest

    if (!track || !isAnyOf(file, 'track.swf')) {
      return
    }

    return {
      kind: 'track',
      track,
    }
  }

  if (!isAnyOf(route, 'iframe')) {
    return
  }

  // The old share dialog put the route in the hash, `/iframe/#album/{album}`, which the player
  // still reads and redirects onto its path.
  if (rest.length === 0) {
    const hash = url.hash.slice(1)

    return readRoute(hash.split('/').filter(Boolean))
  }

  return readRoute(rest)
}

// The values come out of a fragment or a `{track}:{album}` pair, and each goes into a path.
const composeYandexMusicEmbed = (item: YandexMusicItem): EmbedResolverResult => {
  if (item.kind === 'album') {
    const album = encodePathSegment(item.album)

    return {
      provider,
      id: `album/${item.album}`,
      src: `https://music.yandex.ru/iframe/album/${album}`,
      url: `https://music.yandex.ru/album/${album}`,
      ...sizes.list,
    }
  }

  if (item.kind === 'playlist') {
    const owner = encodePathSegment(item.owner)
    const playlist = encodePathSegment(item.playlist)

    return {
      provider,
      id: `playlist/${item.owner}/${item.playlist}`,
      src: `https://music.yandex.ru/iframe/playlist/${owner}/${playlist}`,
      url: `https://music.yandex.ru/users/${owner}/playlists/${playlist}`,
      ...sizes.list,
    }
  }

  const track = encodePathSegment(item.track)
  const album = item.album ? encodePathSegment(item.album) : undefined

  // The track id alone addresses the track, so the album stays out of the key.
  const path = album ? `album/${album}/track/${track}` : `track/${track}`

  return {
    provider,
    id: `track/${item.track}`,
    src: `https://music.yandex.ru/iframe/${path}`,
    url: `https://music.yandex.ru/${path}`,
    ...sizes.track,
  }
}

// The old share dialog wrote "Слушайте {title} — {artist} на Яндекс.Музыке" inside the iframe, the
// title linking the album or track and the artist linking `/artist/{id}`. linkedom parses those
// anchors as children, and jsdom keeps the iframe's content as raw text.
const readFallbackAnchors = (element: Element | undefined): Array<Element> => {
  if (!element) {
    return []
  }

  const anchors = Array.from(element.querySelectorAll('a[href]'))

  if (anchors.length || !element.textContent) {
    return anchors
  }

  const container = element.ownerDocument.createElement('div')
  setInnerHtml(container, element.textContent)

  return Array.from(container.querySelectorAll('a[href]'))
}

const readAnchorRoute = (anchor: Element, context: TransformContext | undefined): string => {
  const parsed = parseUrlOnHosts(matchUrl(attr(anchor, 'href'), context), hosts)

  if (!parsed) {
    return ''
  }

  const [route = ''] = getPathSegments(parsed)

  return route
}

const readFallback = (
  element: Element | undefined,
  context: TransformContext | undefined,
): Partial<EmbedResolverResult> => {
  const anchors = readFallbackAnchors(element)
  const title = anchors.find((anchor) =>
    isAnyOf(readAnchorRoute(anchor, context), ['album', 'track']),
  )
  const artist = anchors.find((anchor) => isAnyOf(readAnchorRoute(anchor, context), 'artist'))

  return {
    title: text(title),
    author: text(artist),
  }
}

const yandexMusicResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  const item = readYandexMusicItem(url)

  if (!item) {
    return
  }

  return { ...composeYandexMusicEmbed(item), ...readFallback(element, context) }
}

// Yandex Music's player iframe, on its path or hash route, and its retired Flash track player in
// an `<embed>` or `<object>`, which renders nothing and names the track in its path.
export const yandexMusicEmbedResolver = createUrlEmbedResolver(hosts, yandexMusicResolveEmbed)
