// biome-ignore-all lint/plugin/noUrlHookBypass: The url module: it holds the only parse of a raw url.
import {
  addMissingScheme,
  archiveExtensions,
  audioExtensions,
  type ComposedUrlHooks,
  codeExtensions,
  collapseSlashRuns,
  composeUrlHooks,
  documentExtensions,
  endsWithAnyOf,
  feedExtensions,
  fixEscapedAmpersands,
  fixMalformedQuery,
  flashExtensions,
  getQueryPairs,
  getQueryParam,
  imageExtensions,
  installerExtensions,
  isAnyOf,
  isHostOrSubdomainOf,
  type MatchedUrl,
  type Nullish,
  pageExtensions,
  parseMatchedUrl,
  parseUrl,
  subtitleExtensions,
  trimUrlValues,
  videoExtensions,
  webAudioExtensions,
  webImageExtensions,
  webVideoExtensions,
} from 'trousse'
import type { AssetType, TransformContext, UrlRole } from '../types.js'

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

  const title = getQueryParam(parseWrittenUrl(value), 'title')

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

// The one reading of every url a reader gets, whatever carried it. The host is checked on the
// matched url, with `isHostOf` where a platform's subdomains serve other sites, and the glued-query
// and whitespace repairs run after it, so a frame no resolver claims keeps its published url.
export const parseUrlOnHosts = (
  url: Nullish<MatchedUrl | URL>,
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

// The one repair chain every carrier is read through: fold an escaped `&amp;`, collapse a run of
// slashes, fix a glued query and trim whitespace in values. A working url can break under it, so
// only a url a resolver recognised takes it.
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
export const parseRepairedUrl = (url: Nullish<MatchedUrl>): URL | undefined => {
  if (!url) {
    return
  }

  return parseCarrierUrl(repairUrl(url))
}

// The same reading for a player any site can host, where a url naming no host is no player.
export const parseHostedUrl = (url: Nullish<MatchedUrl>): URL | undefined => {
  if (!url) {
    return
  }

  return parseUrl(repairUrl(url))
}

const defaultUrlHooks = composeUrlHooks()

// A url read for the file name, format or size it states, which a caller's matcher may drop.
export const parseWrittenUrl = (url: Nullish<string>): URL | undefined => {
  return parseMatchedUrl(defaultUrlHooks.matchUrl(url), placeholderBaseUrl)
}

// Every ending that tells a file name from a host, so `config.xml` and `index.php` name no host.
const nonHostEndings = [
  ...fileExtensions,
  ...archiveExtensions,
  ...codeExtensions,
  ...feedExtensions,
  ...flashExtensions,
  ...installerExtensions,
  ...pageExtensions,
  ...subtitleExtensions,
]

// A url written inside another one may name its host and no scheme, `www.example.com/one.mp3`,
// which a base url would swallow as a path. `one.mp3` and `audio/one.mp3` stay relative.
export const completeNestedHost = (url: string): string => {
  if (url.startsWith('/')) {
    return url
  }

  const completed = addMissingScheme(url)
  const ending = parseUrl(completed)?.hostname.split('.').at(-1)

  if (completed === url || !lettersRegex.test(ending ?? '') || isAnyOf(ending, nonHostEndings)) {
    return url
  }

  return completed
}

// A parameter whose value goes on into a query of its own.
const nestedQueryRegex = /([?&][^=&?#]+=[^&?#:]+)\?/g
// `title=0/`, a plain value with a stray slash behind it.
const strayEndSlashRegex = /=[\w-]+\/$/

// `?href=www.facebook.com/watch/?v=1` written unencoded. The repair reads the second `?` as an
// `&` unless a scheme marks the nested url, and the nested url then loses its query.
export const escapeNestedQuery = (url: string): string => {
  return url.replace(nestedQueryRegex, (match, parameter: string) => {
    if (!parameter.includes('/') || strayEndSlashRegex.test(parameter)) {
      return match
    }

    return `${parameter}%3F`
  })
}

const urlHooksByContext = new WeakMap<TransformContext, ComposedUrlHooks>()

// The caller's url hooks, composed once per context.
export const getUrlHooks = (context?: TransformContext): ComposedUrlHooks => {
  if (!context) {
    return defaultUrlHooks
  }

  let hooks = urlHooksByContext.get(context)

  if (!hooks) {
    hooks = composeUrlHooks(context)
    urlHooksByContext.set(context, hooks)
  }

  return hooks
}

// A url the resolver refuses stays as written, and so does an absolute one: a repair is a guess on
// a site no resolver knows, and only the caller's cleaner may change a url passed through.
export const resolveOrKeepUrl = (
  url: string,
  context: TransformContext | undefined,
  baseUrl = context?.baseUrl,
): string => {
  if (absoluteUrlRegex.test(url)) {
    return url
  }

  return getUrlHooks(context).resolveUrl(url, baseUrl) ?? url
}

// The url written to the output. One the resolver refuses is cleaned as published. Undefined means
// the cleaner rejected it.
export const cleanUrl = (url: Nullish<string>, context: TransformContext): string | undefined => {
  return getUrlHooks(context).cleanUrl(url, context.baseUrl)
}

// The url of a player or a file the reader loads: cleaned, or nothing when a hook refuses it.
export const cleanLoadedUrl = (
  url: Nullish<string>,
  context: TransformContext,
): string | undefined => {
  const hooks = getUrlHooks(context)

  return hooks.cleanUrl(hooks.resolveUrl(url, context.baseUrl))
}

const readQueryPairs = (url: URL): Array<string> => {
  return getQueryPairs(url).map(([name, value]) => `${name}=${value}`)
}

// A forum or a wiki names its page in the query, `viewtopic.php?p=12`, so two urls that each hold
// a param the other lacks are two pages. One that only adds a param, such as `utm_source`, is not.
const isSameQuery = (target: URL, page: URL): boolean => {
  const targetPairs = new Set(readQueryPairs(target))
  const pagePairs = new Set(readQueryPairs(page))
  const [fewer, more] =
    targetPairs.size < pagePairs.size ? [targetPairs, pagePairs] : [pagePairs, targetPairs]

  return [...fewer].every((pair) => more.has(pair))
}

export const isSamePage = (
  href: string,
  pageUrl: string | undefined,
  hooks: ComposedUrlHooks,
): boolean => {
  if (href.startsWith('#')) {
    return true
  }

  // A caller can name its page as `example.com/post`.
  const resolvedPageUrl = hooks.resolveTypedUrl(pageUrl)
  const resolvedHref = hooks.resolveUrl(href, resolvedPageUrl)
  const target = parseMatchedUrl(hooks.matchUrl(resolvedHref))
  const page = parseMatchedUrl(hooks.matchUrl(resolvedPageUrl))

  if (!target || !page) {
    return false
  }

  return (
    target.origin === page.origin && target.pathname === page.pathname && isSameQuery(target, page)
  )
}
