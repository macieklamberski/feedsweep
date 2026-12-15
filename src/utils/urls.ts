import {
  audioExtensions,
  type ComposedUrlHooks,
  collapseSlashRuns,
  composeUrlHooks,
  documentExtensions,
  endsWithAnyOf,
  fixEscapedAmpersands,
  fixMalformedQuery,
  flashExtensions,
  getQueryParam,
  imageExtensions,
  isHostOrSubdomainOf,
  type MatchedUrl,
  type Nullish,
  parseUrl,
  type RawUrl,
  type RepairedUrl,
  type ResolvedUrl,
  toRawUrl,
  trimUrlValues,
  type UrlHooks,
  videoExtensions,
  webAudioExtensions,
  webImageExtensions,
  webVideoExtensions,
} from 'trousse'
import type { AssetType, ResolveUrlFn, TransformContext, UrlRole } from '../types.js'

// A url read out of a query value or a JSON attribute often names no host of its own.
export const placeholderBaseUrl = 'https://example.com'

const urlShapeRegex = /[:/.]/
const queryOrHashRegex = /[?#]/
const otherSchemeRegex = /^(?!https?:)[a-z][a-z\d+.-]*:/i

// Protocol-relative `//host/path` is left unmatched, so it resolves to the base url's scheme.
export const absoluteUrlRegex = /^[a-z][a-z0-9+.-]*:/i

export const digitsRegex = /^\d+$/
export const alphanumericRegex = /^[A-Za-z0-9]+$/
export const hexRegex = /^[0-9a-f]+$/i
export const wordOrHyphenRegex = /^[\w-]+$/
export const lettersRegex = /^[a-z]+$/i
export const hyphenatedLettersRegex = /^[a-z]+-[a-z]+$/i

// No m3u8 or mpd: only Safari plays them natively, so promoting one breaks the player elsewhere.
export const imageFileRegex = new RegExp(`\\.(${webImageExtensions.join('|')})(\\?|#|$)`, 'i')
export const videoFileRegex = new RegExp(`\\.(${webVideoExtensions.join('|')})(\\?|#|$)`, 'i')
export const audioFileRegex = new RegExp(`\\.(${webAudioExtensions.join('|')})(\\?|#|$)`, 'i')

// A file no browser can play. Flash was blocked everywhere in January 2021, and hosts still
// serve the `.swf` bytes, so a URL that reaches this is one that answers 200 and renders
// nothing whatever a reader does with it.
export const flashFileRegex = new RegExp(`\\.(${flashExtensions.join('|')})(\\?|#|$)`, 'i')

const fileExtensions = [
  ...audioExtensions,
  ...videoExtensions,
  ...imageExtensions,
  ...documentExtensions,
]

const fileRegex = new RegExp(`\\.(${fileExtensions.join('|')})(\\?|#|$)`, 'i')

// Whether a url names audio or video the reader can play as it stands. A podcast host serves the
// episode file from the same domain as its player, so a media url that skips this check reads as
// a player id and the enclosure loses its audio element to a placeholder.
export const isMediaFile = (value: string): boolean => {
  return audioFileRegex.test(value) || videoFileRegex.test(value)
}

// Whether a value names an audio, video, image or document file. The enclosure probe offers every
// attachment a feed carries to every resolver, so a platform whose id shape admits a dot would
// otherwise mint a player for an `.mp3` and take the place of a playable element.
export const isFileName = (value: string): boolean => {
  return fileRegex.test(value)
}

// A MediaWiki file page sits at `/wiki/File:Clip.webm`, so its path ends in the media's own
// extension while the response is HTML. Feeds carry the colon percent-encoded too, and the
// `/w/index.php?title=File:Clip.webm` spelling moves the namespace into the query.
const filePagePathRegex = /\/wiki\/[^/?#]*(?::|%3A)[^/?#]*$/i
const filePageNameRegex = /\/wiki\/[^/?#]*?(?::|%3A)([^/?#]+)$/i

export const isMediaWikiFilePage = (value: string): boolean => {
  const path = value.split(queryOrHashRegex)[0]

  if (filePagePathRegex.test(path)) {
    return true
  }

  if (!endsWithAnyOf(path, '/index.php')) {
    return false
  }

  const title = getQueryParam(parseUrl(value, placeholderBaseUrl), 'title')

  return title?.includes(':') ?? false
}

// The name as the wiki spells it, percent-encoding intact, which is the form `Special:FilePath`
// and the API both take. Only the `/wiki/` spelling, since no feed carries the other on a frame.
export const parseMediaWikiFileName = (value: string): string | undefined => {
  return filePageNameRegex.exec(value.split(queryOrHashRegex)[0])?.[1]
}

// Exact on purpose: Simplecast tells a current id from a legacy eight-hex one by this shape.
export const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// One attribute carrying one url, on one element. neutralizeUnsafeUrls and proxyAssetUrls each
// filter the table below for their own list, so an attribute is declared once for both.
export type UrlAttribute = {
  // Element carrying the attribute. Absent where any element can carry it: an embed or cite
  // placeholder parks its urls on data-* attributes of whatever element it replaced.
  tag?: string
  attribute: string
  // Safety class of the value, which picks the sentinel neutralizeUnsafeUrls swaps an unsafe
  // url for.
  role: UrlRole
  // Kind of asset proxyAssetUrls hands to the caller's proxy, absent where the value is not an
  // asset a proxy can serve. `fromParent` reads the kind off the parent of a <source> or <track>,
  // a video track inside a <video> and an audio one inside an <audio>.
  asset?: AssetType | 'fromParent'
}

// The url-carrying attributes of the two passes. The tag-less rows come first: they are the embed
// and cite placeholder attributes, which sit on whatever element the placeholder replaced, so a
// pass reads them on every element it visits.
export const urlAttributes: Array<UrlAttribute> = [
  { attribute: 'data-embed-url', role: 'link' },
  { attribute: 'data-cite-url', role: 'link' },
  { attribute: 'data-file-url', role: 'link' },
  { attribute: 'formaction', role: 'link' },
  { attribute: 'data-embed-src', role: 'media' },
  { attribute: 'data-embed-thumbnail', role: 'media', asset: 'image' },
  { attribute: 'data-embed-avatar', role: 'media', asset: 'image' },
  { attribute: 'data-cite-icon', role: 'media', asset: 'image' },
  { attribute: 'data-cite-thumbnail', role: 'media', asset: 'image' },
  { tag: 'a', attribute: 'href', role: 'link' },
  { tag: 'area', attribute: 'href', role: 'link' },
  { tag: 'form', attribute: 'action', role: 'link' },
  { tag: 'img', attribute: 'src', role: 'media', asset: 'image' },
  { tag: 'video', attribute: 'src', role: 'media', asset: 'video' },
  { tag: 'video', attribute: 'poster', role: 'media', asset: 'image' },
  { tag: 'audio', attribute: 'src', role: 'media', asset: 'audio' },
  { tag: 'source', attribute: 'src', role: 'media', asset: 'fromParent' },
  { tag: 'track', attribute: 'src', role: 'media', asset: 'fromParent' },
  { tag: 'iframe', attribute: 'src', role: 'media' },
  { tag: 'embed', attribute: 'src', role: 'media' },
  { tag: 'object', attribute: 'data', role: 'media' },
  { tag: 'image', attribute: 'href', role: 'media', asset: 'image' },
]

// The rows that name a tag, keyed by that tag. Tag-less rows are left out: a pass reads those on
// every element.
export const groupUrlAttributesByTag = <Attribute extends UrlAttribute>(
  attributes: ReadonlyArray<Attribute>,
): ReadonlyMap<string, Array<Attribute>> => {
  const grouped = new Map<string, Array<Attribute>>()

  for (const attribute of attributes) {
    if (attribute.tag) {
      const group = grouped.get(attribute.tag) ?? []
      grouped.set(attribute.tag, [...group, attribute])
    }
  }

  return grouped
}

// The class repairs every resolver reads a carrier url through: a query glued onto the path, and
// whitespace around a path segment or a query value. A frame no resolver claims keeps its src.
export const repairCarrierUrl = (url: string): string => {
  return trimUrlValues(fixMalformedQuery(url))
}

// A real, loadable src, not empty and not the `about:blank` lazy placeholder.
export const isUsableSrc = (src: string | null): src is string => {
  const trimmed = src?.trim()

  return !!trimmed && trimmed !== 'about:blank'
}

// Rejects flag-style values like `"1"` / `"true"` / `"loaded"` that some lazy-loading
// libraries park on otherwise-lazy attribute names. A real URL carries a `:`, `/`, or `.`.
export const isUrlShaped = (value: string): boolean => {
  return urlShapeRegex.test(value)
}

// Against a base, `https:/host/path` reads as a path on the base, and feeds write that slash. A
// url with a scheme parses on its own, and only a protocol-relative or payload url takes the base.
const parseCarrierUrl = (url: string): URL | undefined => {
  return parseUrl(url) ?? parseUrl(url, placeholderBaseUrl)
}

// The one reading of every url a reader gets, whatever carried it. The host is checked on the url
// as written, with `isHostOf` where a platform's subdomains serve other sites, and the glued-query
// and whitespace repairs run after it, so a frame no resolver claims keeps `readCarrierUrl`'s url.
export const parseUrlOnHosts = (
  url: Nullish<string | URL>,
  hosts: string | ReadonlyArray<string>,
  isOnHost: (url: URL, hosts: string | ReadonlyArray<string>) => boolean = isHostOrSubdomainOf,
): URL | undefined => {
  if (!url) {
    return
  }

  // A reader re-checking the host of the url it was handed gets the same url back.
  if (url instanceof URL) {
    if (!isOnHost(url, hosts)) {
      return
    }

    return url
  }

  const unescaped = fixEscapedAmpersands(url)
  const carrier = parseCarrierUrl(collapseSlashRuns(unescaped))

  if (!carrier || !isOnHost(carrier, hosts)) {
    return
  }

  return parseRepairedUrl(url)
}

// The one repair chain, read through on every carrier and applied on every url handed to the
// caller's cleaner: fold an escaped `&amp;`, collapse a run of slashes, fix a glued query and trim
// whitespace in values. A `data:`, `mailto:` or `javascript:` value carries no query, so its
// `&amp;` is content and the value stays as written. A repair that leaves the url unparseable is
// dropped, and the folded url stands. A cleaner parses and re-serializes the url, which hides what
// a repair looks for: a space where an `&` belongs is encoded to `%20`, so the value keeps the
// rest of the query.
export const repairUrl = (url: string): string => {
  if (otherSchemeRegex.test(url)) {
    return url
  }

  const folded = collapseSlashRuns(fixEscapedAmpersands(url))
  const repaired = repairCarrierUrl(folded)

  return parseCarrierUrl(repaired) ? repaired : folded
}

// A carrier url on any host, read through the class repairs `parseUrlOnHosts` runs after its
// host check: a pass that unwraps a proxy on whatever site hosts it has no host list to check.
export const parseRepairedUrl = (url: Nullish<string>): URL | undefined => {
  if (!url) {
    return
  }

  return parseCarrierUrl(repairUrl(url))
}

type CachedUrlHooks = {
  fns: UrlHooks
  hooks: ComposedUrlHooks
}

const urlHooksByContext = new WeakMap<TransformContext, CachedUrlHooks>()

// The hooks a comparison with no context repairs through: the default repair and nothing else.
const defaultUrlHooks = composeUrlHooks()

// The context's url hooks composed once per context and its hook functions: the default repair,
// then its resolveUrlFn and the http(s) guard, and its matchUrlFn, which falls back to its
// cleanUrlFn. A hook function set on the context in place composes them again.
export const getUrlHooks = (context: TransformContext): ComposedUrlHooks => {
  const fns: UrlHooks = {
    resolveUrlFn: context.resolveUrlFn,
    matchUrlFn: context.matchUrlFn ?? context.cleanUrlFn,
    cleanUrlFn: context.cleanUrlFn,
  }
  const cached = urlHooksByContext.get(context)

  if (
    cached &&
    cached.fns.resolveUrlFn === fns.resolveUrlFn &&
    cached.fns.matchUrlFn === fns.matchUrlFn &&
    cached.fns.cleanUrlFn === fns.cleanUrlFn
  ) {
    return cached.hooks
  }

  const hooks = composeUrlHooks(fns)
  urlHooksByContext.set(context, { fns, hooks })

  return hooks
}

// A url no repair has answered yet. A repaired, resolved or matched url is refused, since a
// second repair decodes it again.
type Unrepaired<TUrl> = TUrl extends RepairedUrl | ResolvedUrl | MatchedUrl ? never : TUrl

// Overloaded so a definite URL returns a string, with no undefined fallback needed at the call
// site. Only a possibly-undefined input widens the result.
type ResolveOrKeepUrl = {
  <TUrl extends string>(
    url: TUrl & Unrepaired<TUrl>,
    context: TransformContext,
  ): RawUrl | ResolvedUrl
  <TUrl extends string | undefined>(
    url: TUrl & Unrepaired<TUrl>,
    context: TransformContext,
  ): RawUrl | ResolvedUrl | undefined
}

export const resolveOrKeepUrl: ResolveOrKeepUrl = ((
  url: string | undefined,
  context: TransformContext,
) => {
  if (!url) {
    return
  }

  if (absoluteUrlRegex.test(url)) {
    return toRawUrl(url)
  }

  return getUrlHooks(context).repairAndResolveUrl(url, context.baseUrl) ?? toRawUrl(url)
}) as ResolveOrKeepUrl

// A url a caller already repaired resolves with no second repair, and one that will not resolve
// stays as given.
export const resolveRepairedUrl = (
  url: string,
  context: TransformContext,
): string | ResolvedUrl => {
  if (absoluteUrlRegex.test(url)) {
    return url
  }

  return getUrlHooks(context).resolveUrl(url, context.baseUrl) ?? url
}

export const resolveOrDropUrl = <TUrl extends string | undefined>(
  url: TUrl & Unrepaired<TUrl>,
  context: TransformContext,
): ResolvedUrl | undefined => {
  // Widened, since the composed hook cannot check its own stage on a generic url.
  const raw: string | undefined = url

  if (!raw) {
    return
  }

  return getUrlHooks(context).repairAndResolveUrl(raw, context.baseUrl)
}

// Overloaded the same way and for the same reason as resolveOrKeepUrl: cleaning a definite url
// answers with a definite one, so composing the two keeps whichever answer the resolve step gave.
type CleanUrl = {
  <TUrl extends string>(url: TUrl & Unrepaired<TUrl>, context?: TransformContext): string
  <TUrl extends string | undefined>(
    url: TUrl & Unrepaired<TUrl>,
    context?: TransformContext,
  ): string | undefined
}

type CleanResolvedUrl = {
  (url: ResolvedUrl, context?: TransformContext): string
  (url: ResolvedUrl | undefined, context?: TransformContext): string | undefined
}

const applyCleaner = (url: string, shouldRepair: boolean, context?: TransformContext): string => {
  if (!context?.cleanUrlFn) {
    return url
  }

  const hooks = getUrlHooks(context)
  // A url resolveUrlFn rejects, such as a mailto: link, reaches the cleaner as written.
  const cleanable = shouldRepair ? (hooks.repairAndResolveUrl(url, context.baseUrl) ?? url) : url
  const cleaned = hooks.cleanUrl(cleanable)

  // An empty cleaned url keeps the input url.
  if (!cleaned) {
    return url
  }

  return cleaned
}

// Every url feedsweep hands to the caller's cleanUrlFn goes through here, repaired and resolved
// first by the composed hooks. With no cleaner the url stays as written, as a frame no resolver
// claims keeps its src.
export const cleanUrl: CleanUrl = ((url: string | undefined, context?: TransformContext) => {
  if (!url) {
    return
  }

  return applyCleaner(url, true, context)
}) as CleanUrl

// A url that is only compared, never written, is repaired by the composed hooks with no cleaner
// too, then goes through the caller's matchUrlFn, or its cleanUrlFn. A measurement prefix such as
// `media.blubrry.com/{show}/{file}` names the bare file.
export const cleanMatchUrl: CleanUrl = ((url: string | undefined, context?: TransformContext) => {
  if (!url) {
    return
  }

  const hooks = context ? getUrlHooks(context) : defaultUrlHooks
  const repaired = hooks.repairUrl(url, context?.baseUrl)
  const matched = hooks.matchUrl(repaired)

  // An empty matched url keeps the repaired url.
  if (!matched) {
    return repaired
  }

  return matched
}) as CleanUrl

// A url `repairAndResolveUrl` answered is already repaired, and repair is not idempotent, so it
// reaches the cleaner with no second repair.
export const cleanResolvedUrl: CleanResolvedUrl = ((url, context?: TransformContext) => {
  if (!url) {
    return
  }

  return applyCleaner(url, false, context)
}) as CleanResolvedUrl

// The src of a frame no resolver claims reaches the cleaner as written. The repairs read a url's
// grammar the way the platforms a resolver knows write it, and on a host nobody checked an `&` or
// a `?` can be load-bearing: a stray `?` in a Google Docs url answers 200 as written and 400
// repaired.
export const cleanUnclaimedUrl: CleanResolvedUrl = ((url, context?: TransformContext) => {
  if (!url) {
    return
  }

  return applyCleaner(url, false, context)
}) as CleanResolvedUrl

type PrepareUrl = {
  <TUrl extends string>(url: TUrl & Unrepaired<TUrl>, context: TransformContext): string
  <TUrl extends string | undefined>(
    url: TUrl & Unrepaired<TUrl>,
    context: TransformContext,
  ): string | undefined
}

// Every url a result hands on: resolved against the base, then through the caller's cleanUrlFn,
// repaired once on the way.
export const prepareUrl: PrepareUrl = ((url: string | undefined, context: TransformContext) => {
  if (!url) {
    return
  }

  if (absoluteUrlRegex.test(url)) {
    return cleanUrl(url, context)
  }

  const resolved = getUrlHooks(context).repairAndResolveUrl(url, context.baseUrl)

  if (!resolved) {
    return cleanUrl(url, context)
  }

  return cleanResolvedUrl(resolved, context)
}) as PrepareUrl

export const isSamePage = (
  href: string,
  baseUrl: string | undefined,
  resolveUrlFn: ResolveUrlFn,
): boolean => {
  if (href.startsWith('#')) {
    return true
  }

  if (!baseUrl) {
    return false
  }

  const resolvedHref = resolveUrlFn(href, baseUrl)
  const resolvedBase = resolveUrlFn(baseUrl, undefined)

  if (!resolvedHref || !resolvedBase) {
    return false
  }

  const target = parseUrl(resolvedHref)
  const base = parseUrl(resolvedBase)

  if (!target || !base) {
    return false
  }

  return target.origin === base.origin && target.pathname === base.pathname
}
