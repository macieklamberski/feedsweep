import {
  composeQuery,
  getPathSegments,
  getQueryParam,
  getQueryParams,
  isAnyOf,
  isPlainObject,
  toMap,
  trimString,
} from 'trousse'
import type {
  EmbedRenderHint,
  EmbedResolverResult,
  FieldCleaner,
  ResolveUrlEmbed,
  TransformContext,
} from '../types.js'
import { attr, jsonAttr } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createUrlEmbedResolver, matchNestedUrl, matchUrl } from '../utils/widgets.js'

// The player is fluid-width and fixed-height: a compact bar for a single item, a taller box for
// a collection.
// oEmbed answers 351 for a show's /video frame, and the plain frame minted here is the 152 card.
const spotifyHeights = toMap({
  track: 152,
  episode: 152,
  show: 152,
  album: 352,
  playlist: 352,
  artist: 352,
})

// `embed` opens a player path, `embed-podcast` its older podcast-only twin, `intl-{lang}` a
// localized page path. Whatever follows the id (`/video` on a video podcast) is decorative.
const pathPrefixRegex = /^(?:embed|embed-podcast|intl-[a-z]{2})$/i
// spotify:{type}:{id}, or the owned playlist form spotify:user:{handle}:playlist:{id}.
// The pre-2017 snippet framed `embed.spotify.com/?uri=spotify:{type}:{id}`, and that host still
// serves a player.
const legacyUriRegex = /^spotify:(?:.*:)?([a-z]+):([a-zA-Z0-9]+)$/i
// Substack writes `By {owner}` where a playlist card's act goes, and Spotify names that same
// account bare on its own player.
const ownerPrefixRegex = /^By /

type SubstackItemAttributes = {
  image?: string
  title?: string
  subtitle?: string
  description?: string
}

const provider = 'spotify'
const hosts = ['spotify.com']
const imageHosts = ['scdn.co']

// The act under the title is the publisher Spotify's own show page prints: the show's own, and
// for an episode the publisher of the show it ran in.
const publisherTypes = ['show', 'episode']

// Substack renders the player inside its own iframe and hangs the item's card on the same
// element as JSON.
const readSubstackItem = (
  element: Element,
  type: string,
  context: TransformContext | undefined,
): Partial<EmbedResolverResult> => {
  const attributes = jsonAttr<SubstackItemAttributes>(element, 'data-attrs')

  if (!attributes) {
    return {}
  }

  const isPublisherType = isAnyOf(type, publisherTypes)
  const act = isAnyOf(type, 'playlist')
    ? attributes.subtitle?.replace(ownerPrefixRegex, '')
    : attributes.subtitle

  return {
    title: attributes.title,
    author: isPublisherType ? undefined : act,
    publisher: isPublisherType ? attributes.subtitle : undefined,
    // Some payloads carry an empty description string.
    description: trimString(attributes.description),
    thumbnail: parseUrlOnHosts(matchUrl(attributes.image, context), imageHosts)
      ? attributes.image
      : undefined,
  }
}

// The start position Spotify's embed generator writes for an episode, in seconds.
const spotifyEmbedParams = ['t']

// The path both the carrier and the `uri` parameter spell the same way: an optional route prefix,
// then the ownership form, then the type and id.
const readPathPair = (url: URL | undefined): [string, string] | undefined => {
  if (!url) {
    return
  }

  const segments = getPathSegments(url)
  const [prefixOrType] = segments
  const named = pathPrefixRegex.test(prefixOrType ?? '') ? segments.slice(1) : segments
  const [userOrType] = named
  // The same ownership spelled as a path, `/embed/user/{handle}/playlist/{id}`.
  const owned = isAnyOf(userOrType, 'user') ? named.slice(2) : named
  const [type, id] = owned

  if (!type || !id) {
    return
  }

  return [type, id]
}

// Spotify's player iframe, in the modern path form and the pre-2017 embed.spotify.com/?uri= form.
export const spotifyResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  // The `uri` parameter also carries an open.spotify.com url, in every spelling the carrier's own
  // path has: the `intl-{lang}` prefix, an `/embed/` prefix and the `user/{handle}/playlist/{id}`
  // ownership form.
  const uri = getQueryParam(url, 'uri')
  const legacy = legacyUriRegex.exec(uri ?? '')
  const page = parseUrlOnHosts(matchNestedUrl(uri, url, context), hosts)
  // The type and id are taken as a pair from whichever source names both, never one from each:
  // a path stating a type and no id would otherwise take its id from the parameter and mint one
  // resource's id under another's type.
  const pair = readPathPair(url) ?? (legacy ? [legacy[1], legacy[2]] : readPathPair(page))
  const [type, id] = pair ?? []

  if (!type || !id || !spotifyHeights.has(type.toLowerCase())) {
    return
  }

  const card = element ? readSubstackItem(element, type, context) : {}

  return {
    provider,
    id: `${type}/${id}`,
    src: `https://open.spotify.com/embed/${type}/${id}${composeQuery(getQueryParams(url, spotifyEmbedParams))}`,
    url: `https://open.spotify.com/${type}/${id}`,
    thumbnail: card.thumbnail,
    height: spotifyHeights.get(type.toLowerCase()),
    // Some payloads carry an empty title string, and ?? would let it shadow the stated one.
    title: card.title?.trim() || attr(element, 'title'),
    description: card.description,
    author: card.author,
    publisher: card.publisher,
  }
}

export const spotifyEmbedResolver = createUrlEmbedResolver(hosts, spotifyResolveEmbed)

export const spotifyFieldCleaners: Array<FieldCleaner> = [
  { provider, field: 'title', strip: 'Spotify Embed:' },
  // A copied YouTube snippet with the src swapped.
  { provider, field: 'title', drop: 'YouTube video player' },
  { provider, field: 'description', drop: /^(?:album|episode|playlist|podcast|podcast episode)$/ },
]

// The player posts its ready message as an object, and takes the play command as one too: the
// same command as a JSON string is ignored.
export const isSpotifyReady = (data: unknown): boolean => {
  return isPlainObject(data) && data.type === 'ready'
}

export const spotifyRenderHint: EmbedRenderHint = {
  provider,
  isReady: isSpotifyReady,
  requestPlay: { command: 'play' },
}
