import { isString, type NormalizeOptions, normalizeUrl, stripUrlIgnorableChars } from 'trousse'
import type { Enclosure, TransformContext } from '../types.js'
import { setInnerHtml } from './dom.js'
import { getImageFingerprint, getSizeKeywordRank, getUrlSizeHint } from './images.js'
import {
  cleanUrl,
  getUrlHooks,
  isMediaFile,
  isMediaWikiFilePage,
  isUrlShaped,
  parseWrittenUrl,
} from './urls.js'
import { getEmbedSize, resolveNestedUrl } from './widgets.js'

// Marks an injected element so a repeat run skips it and stripDuplicateEnclosures (an
// opt-in heuristic) can tell it from the item's own inline content.
export const enclosureMarker = 'data-enclosure'

const kindTypePrefixes = ['audio/', 'video/', 'image/'] as const
const enclosureKinds = ['audio', 'video', 'image'] as const

// A JSON-escaped `&` that lost its backslash, `\u0026` or `\u0026amp;` without its semicolon,
// anywhere after the `?`. A file name can carry the text `u0026` as written.
const strippedJsonAmpersandRegex = /(?<=\?.*)u0026(?:amp)?/g
const playableTypeRegex = /^(?:audio|video)\//i

// The semicolon is required, so a url quoted in the text keeps `&copy=1` as written.
const characterReferenceRegex = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi

// The server never sees a url's hash, so a file's hash cannot name another file. A player page's
// script reads its hash, which can name the item, as Issuu's `embed.html#{configId}` does.
const fileElements = ['audio', 'video', 'source']

const mediaFingerprintOptions: NormalizeOptions = {
  stripScheme: true,
  stripAuthentication: true,
  stripWww: true,
  stripTrailingSlash: true,
  sortQueryParams: true,
  stripEmptyQuery: true,
  normalizeEncoding: true,
  normalizeUnicode: true,
}

export const isFileElement = (element: Element): boolean => {
  return fileElements.includes(element.localName)
}

// One file written over `http` and `https` is one fingerprint, and the output keeps what the feed
// wrote. An empty fingerprint names no file and equals no other.
export const buildUrlFingerprint = (
  url: string,
  isFile: boolean,
  context?: TransformContext,
): string => {
  return normalizeUrl(getUrlHooks(context).matchUrl(url, context?.baseUrl), {
    ...mediaFingerprintOptions,
    stripFragment: isFile,
  })
}

// The image fingerprint drops a file's query, which is what tells podcast proxy episodes apart.
// A podcast proxy's audio url is `…/play.mp3?url={episode}`, so its identity lives in the query.
// Audio, video and embeds have no scaled variants.
export const buildMediaFingerprint = (element: Element, context?: TransformContext): string => {
  const src = element.getAttribute('src') ?? element.getAttribute('data-embed-src') ?? ''

  // An image fingerprint is already folded and carries no scheme. Only a host with a port parses,
  // as a scheme, and that only sorts its query.
  if (element.localName === 'img') {
    return normalizeUrl(getImageFingerprint(src, context), mediaFingerprintOptions)
  }

  return buildUrlFingerprint(src, isFileElement(element), context)
}

// PeerTube ships an audio-only rendition as `type="audio/mp4"` under `medium="video"`, so the
// type decides whenever it names a kind. A type naming none, `text/html` or a stream manifest,
// leaves the medium to answer.
export const isEnclosureKind = (
  enclosure: Enclosure,
  kind: 'audio' | 'video' | 'image',
): boolean => {
  const typed = kindTypePrefixes.find((prefix) => enclosure.type?.startsWith(prefix))

  if (typed) {
    return typed === `${kind}/`
  }

  return enclosure.medium === kind
}

// An enclosure of a media kind names a file, and an untyped one may name a player page.
const isFileEnclosure = (enclosure: Enclosure): boolean => {
  return enclosureKinds.some((kind) => isEnclosureKind(enclosure, kind))
}

// A page can name a file in its query, as `/watch?file=one.mp4` does, or in a wiki's `File:` path.
export const hasMediaFilePath = (enclosure: Enclosure): boolean => {
  const pathname = parseWrittenUrl(enclosure.url)?.pathname ?? ''

  return isMediaFile(pathname) && !isMediaWikiFilePage(pathname)
}

export const isPlayableFile = (enclosure: Enclosure): boolean => {
  return playableTypeRegex.test(enclosure.type ?? '') || hasMediaFilePath(enclosure)
}

const isPreferredVariant = (incoming: Enclosure, kept: Enclosure): boolean => {
  const incomingUrl = incoming.url ?? ''
  const keptUrl = kept.url ?? ''
  const incomingHint = getUrlSizeHint(incomingUrl)
  const keptHint = getUrlSizeHint(keptUrl)

  const incomingIsOriginal = incomingHint === 0
  const keptIsOriginal = keptHint === 0
  if (incomingIsOriginal !== keptIsOriginal) {
    return incomingIsOriginal
  }

  if (incomingHint !== keptHint) {
    return incomingHint > keptHint
  }

  // A rank of 0 is a keyword the table cannot order, so it must not lose to a ranked one:
  // preview is a thumbnail on one host and full-size on another.
  if (incomingIsOriginal && keptIsOriginal) {
    const incomingRank = getSizeKeywordRank(incomingUrl)
    const keptRank = getSizeKeywordRank(keptUrl)

    if (incomingRank !== 0 && keptRank !== 0 && incomingRank !== keptRank) {
      return incomingRank > keptRank
    }
  }

  return keptUrl.includes('?') && !incomingUrl.includes('?')
}

// A feed often lists one image twice, as an enclosure and a media:content at another size or
// with a ?w= query. An audio or video query string often carries identity, as on a podcast proxy.
const dedupeImageEnclosures = (
  enclosures: ReadonlyArray<Enclosure>,
  context: TransformContext,
): Array<Enclosure> => {
  const indexByKey = new Map<string, number>()
  const result: Array<Enclosure> = []

  for (const enclosure of enclosures) {
    if (!isString(enclosure.url) || !isEnclosureKind(enclosure, 'image')) {
      result.push(enclosure)
      continue
    }

    const key = getImageFingerprint(enclosure.url, context)
    const existingIndex = indexByKey.get(key)

    if (existingIndex === undefined) {
      indexByKey.set(key, result.length)
      result.push(enclosure)
      continue
    }

    if (isPreferredVariant(enclosure, result[existingIndex])) {
      result[existingIndex] = enclosure
    }
  }

  return result
}

const getKindRank = (rendition: Enclosure): number => {
  if (isEnclosureKind(rendition, 'video')) {
    return 3
  }

  if (isEnclosureKind(rendition, 'audio')) {
    return 2
  }

  if (isEnclosureKind(rendition, 'image')) {
    return 1
  }

  return 0
}

// PeerTube and every `podcast:alternateEnclosure` state a height and no width, so an area that
// multiplies the two is zero for the whole ladder.
const getRenditionArea = (rendition: Enclosure): number => {
  const width = rendition.width ?? rendition.height ?? 0
  const height = rendition.height ?? rendition.width ?? 0

  return width * height
}

// What orders two renditions of one thing, most significant first. A group can hold the video,
// its poster, an audio-only copy and a stream manifest, so kind outranks the publisher's default
// flag and the flag settles the rest. A ladder that states no dimensions falls to bytes, and
// every rendition of a group runs the same length.
const getRenditionRanks = (rendition: Enclosure): Array<number> => {
  return [
    getKindRank(rendition),
    rendition.isDefault ? 1 : 0,
    getRenditionArea(rendition),
    rendition.length ?? 0,
  ]
}

const outranksRendition = (incoming: Enclosure, kept: Enclosure): boolean => {
  const incomingRanks = getRenditionRanks(incoming)
  const keptRanks = getRenditionRanks(kept)

  for (const [index, rank] of incomingRanks.entries()) {
    if (rank !== keptRanks[index]) {
      return rank > keptRanks[index]
    }
  }

  return false
}

// A media group is one thing in several renditions, so only one of them renders.
const pickGroupRendition = (renditions: ReadonlyArray<Enclosure>): Enclosure | undefined => {
  let picked = renditions[0]

  for (const rendition of renditions) {
    if (outranksRendition(rendition, picked)) {
      picked = rendition
    }
  }

  return picked
}

// An entry outside any group that names the same file as a group member is that member listed
// again, so it joins the group: it keeps its own position and takes the member's fields.
const foldEqualMembers = (
  enclosures: ReadonlyArray<Enclosure>,
  context: TransformContext,
): Array<Enclosure> => {
  const members = new Map<string, Enclosure>()

  for (const enclosure of enclosures) {
    if (enclosure.groupIndex !== undefined && isString(enclosure.url)) {
      const fingerprint = buildUrlFingerprint(enclosure.url, isFileEnclosure(enclosure), context)

      members.set(fingerprint, enclosure)
    }
  }

  if (!members.size) {
    return [...enclosures]
  }

  const emitted = new Set<Enclosure>()
  const folded: Array<Enclosure> = []

  for (const enclosure of enclosures) {
    if (enclosure.groupIndex !== undefined) {
      if (!emitted.has(enclosure)) {
        emitted.add(enclosure)
        folded.push(enclosure)
      }

      continue
    }

    if (!isString(enclosure.url)) {
      folded.push(enclosure)
      continue
    }

    const fingerprint = buildUrlFingerprint(enclosure.url, isFileEnclosure(enclosure), context)
    const member = members.get(fingerprint)

    if (!member) {
      folded.push(enclosure)
      continue
    }

    if (!emitted.has(member)) {
      emitted.add(member)
      folded.push({ ...enclosure, ...member })
    }
  }

  return folded
}

// Keeps one rendition per group, in the place the group's first member had. Enclosures outside
// a group pass through as they are.
const collapseGroups = (
  enclosures: ReadonlyArray<Enclosure>,
  context: TransformContext,
): Array<Enclosure> => {
  const folded = foldEqualMembers(enclosures, context)
  const groups = new Map<number, Array<Enclosure>>()

  for (const enclosure of folded) {
    if (enclosure.groupIndex === undefined) {
      continue
    }

    const renditions = groups.get(enclosure.groupIndex) ?? []
    renditions.push(enclosure)
    groups.set(enclosure.groupIndex, renditions)
  }

  const collapsed: Array<Enclosure> = []

  for (const enclosure of folded) {
    if (enclosure.groupIndex === undefined) {
      collapsed.push(enclosure)
      continue
    }

    const renditions = groups.get(enclosure.groupIndex)

    if (renditions?.[0] !== enclosure) {
      continue
    }

    // A group whose every url the caller's hooks refuse renders nothing.
    const accepted = renditions.filter(({ playerUrl, url }) => cleanUrl(playerUrl ?? url, context))
    const rendition = pickGroupRendition(accepted)

    if (rendition) {
      collapsed.push(rendition)
    }
  }

  return collapsed
}

// Query param values that are themselves urls, e.g. the file url inside a player page like
// player.example.com/?media_url=<file>.
const extractNestedUrls = (url: string, context: TransformContext): Array<string> => {
  const parsed = parseWrittenUrl(url)

  if (!parsed) {
    return []
  }

  const nested: Array<string> = []

  for (const value of parsed.searchParams.values()) {
    const nestedUrl = isUrlShaped(value) ? resolveNestedUrl(value, parsed, context) : undefined

    if (nestedUrl) {
      nested.push(nestedUrl)
    }
  }

  return nested
}

const hasPlayerUrl = ({ playerUrl }: Enclosure): boolean => {
  return isString(playerUrl) && !!stripUrlIgnorableChars(playerUrl)
}

// rawvoice:embed carries the player as raw embed HTML: an iframe, or a native <audio> for the
// enclosure's own file, or plain text.
const extractEnclosureFromEmbed = (
  enclosure: Enclosure,
  document: Document,
  context: TransformContext,
): Enclosure => {
  if (!enclosure.playerEmbed) {
    return enclosure
  }

  const { playerEmbed, ...rest } = enclosure
  const container = document.createElement('div')
  setInnerHtml(container, playerEmbed)

  const frame = container.querySelector('iframe[src], embed[src]')

  if (!frame) {
    return rest
  }

  // The size moves whole from whichever source states one, the enclosure's own Media RSS
  // dimensions first and the frame's otherwise: a width the feed stated beside a height the iframe
  // stated is a box neither describes. A lone height is the size a fixed-height player states.
  const { resolveUrl } = getUrlHooks(context)
  const frameSize = getEmbedSize(frame, 0)
  const stated = rest.width || rest.height ? rest : frameSize
  // The frame is a player page, so it is no file to show in place of the stated player.
  const frameUrl = hasPlayerUrl(rest) ? undefined : (frame.getAttribute('src') ?? undefined)

  return {
    ...rest,
    url: resolveUrl(rest.url, context.baseUrl) ?? frameUrl,
    ...(stated.width && { width: stated.width }),
    ...(stated.height && { height: stated.height }),
  }
}

// Some feeds escape these fields twice, so parsing the feed leaves `&#039;` in plain text.
export const decodeCharacterReferences = (value: string, document: Document): string => {
  const holder = document.createElement('div')

  return value.replace(characterReferenceRegex, (reference) => {
    setInnerHtml(holder, reference)

    return holder.textContent ?? reference
  })
}

export const readEnclosure = (
  enclosure: Enclosure,
  document: Document,
  context: TransformContext,
): Enclosure => {
  const extracted = extractEnclosureFromEmbed(enclosure, document, context)
  let url = extracted.url

  if (isString(url)) {
    url = url.replace(strippedJsonAmpersandRegex, '&')
  }

  const { resolveUrl } = getUrlHooks(context)
  const { title, description, playerUrl } = extracted

  // A player url the resolver refuses stays as published, so the enclosure still counts as one
  // with a player: without it a page of a video would go into a <video>.
  return {
    ...extracted,
    url: resolveUrl(url, context.baseUrl),
    ...(isString(title) && { title: decodeCharacterReferences(title, document) }),
    ...(isString(description) && { description: decodeCharacterReferences(description, document) }),
    playerUrl: hasPlayerUrl(extracted)
      ? (resolveUrl(playerUrl, context.baseUrl) ?? playerUrl)
      : undefined,
  }
}

// A podcast host pairs a plain <enclosure> with a player page carrying the file url in a query
// param, like …/?media_url=<file>, and the param name varies by host.
const mergePlayerEnclosures = (
  enclosures: ReadonlyArray<Enclosure>,
  context: TransformContext,
): Array<Enclosure> => {
  const result = [...enclosures]
  const removed = new Set<number>()

  const findFileIndex = (nestedUrl: string, playerIndex: number): number => {
    return result.findIndex((candidate, index) => {
      if (index === playerIndex || removed.has(index) || !isString(candidate.url)) {
        return false
      }

      // A url read out of a player page's query may name a page, so both keep their hash.
      return (
        buildUrlFingerprint(candidate.url, false, context) ===
        buildUrlFingerprint(nestedUrl, false, context)
      )
    })
  }

  for (let playerIndex = 0; playerIndex < result.length; playerIndex++) {
    const player = result[playerIndex]

    if (removed.has(playerIndex) || !isString(player.url)) {
      continue
    }

    for (const nested of extractNestedUrls(player.url, context)) {
      const fileIndex = findFileIndex(nested, playerIndex)

      if (fileIndex === -1) {
        continue
      }

      const file = result[fileIndex]
      const isPageRefused = !file.playerUrl && !cleanUrl(player.url, context)
      // A player page often carries the display size the file entry lacks. A refused one names a
      // player that is not shown, so its size is not the file's.
      const page = isPageRefused ? {} : player

      result[Math.min(playerIndex, fileIndex)] = {
        ...page,
        ...file,
        playerUrl: file.playerUrl ?? player.url,
      }
      removed.add(Math.max(playerIndex, fileIndex))
      break
    }
  }

  return result.filter((_, index) => !removed.has(index))
}

// Gets the read enclosures into the shape injection works with: one rendition per group, image
// variants collapsed, player pages merged with their files.
export const prepareEnclosures = (
  enclosures: ReadonlyArray<Enclosure>,
  context: TransformContext,
): Array<Enclosure> => {
  const collapsed = collapseGroups(enclosures, context)
  const deduped = dedupeImageEnclosures(collapsed, context)

  return mergePlayerEnclosures(deduped, context)
}
