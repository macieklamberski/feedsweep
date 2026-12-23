import {
  coerceArray,
  collapseSlashRuns,
  composeQuery,
  fixEscapedAmpersands,
  isAnyOf,
  isString,
  type MatchedUrl,
  type MaybePromise,
  type Nullish,
  startsWithAnyOf,
  trimObject,
  trimString,
} from 'trousse'
import type {
  CiteResolverResult,
  Companions,
  DomTransform,
  EmbedResolverResult,
  FieldCleaner,
  MediaResolverResult,
  ParseDateFn,
  ResolveUrlEmbed,
  TransformContext,
  WidgetResolver,
  WidgetResolverResult,
} from '../types.js'
import {
  attr,
  type GeneratedWrapperType,
  getElementDimensions,
  getPairRatio,
  getStylePairRatio,
  getWrapperRatio,
  hasText,
  isPercentageSized,
  paramValue,
  textNode,
} from './dom.js'
import {
  audioFileRegex,
  cleanLoadedUrl,
  cleanUrl,
  completeNestedHost,
  completeNestedQueryHost,
  getUrlHooks,
  isMediaWikiFilePage,
  parseUrlOnHosts,
  placeholderBaseUrl,
  repairUrl,
  resolveOrKeepUrl,
  videoFileRegex,
  wordOrHyphenRegex,
} from './urls.js'

const parseOrKeepDate = (
  date: string | undefined,
  parseDateFn: ParseDateFn | undefined,
): string | undefined => {
  if (!date) {
    return
  }

  return parseDateFn?.(date) ?? date
}

const leadingAtRegex = /^@+/

// An account name in the display form the platform itself writes, for the platforms whose own
// naming carries the sigil. Only a leading run is stripped, so a full Mastodon handle keeps the
// `@` that separates its instance. On a platform that writes bare names it invents a handle.
export const atUsername = (name: string): string => {
  return `@${name.replace(leadingAtRegex, '')}`
}

export const bareHandleRegex = /@([A-Za-z0-9_.]{1,30})/

// The first `@handle` in an element's text, read one element's own text at a time: a minified
// embed dialog joins "Post by @handle" and "View on Threads" with no space between them.
export const findBareHandle = (element: Element): string | undefined => {
  for (const node of [element, ...element.querySelectorAll('*')]) {
    const handle = bareHandleRegex.exec(textNode(node) ?? '')?.[1]

    if (handle) {
      return handle
    }
  }
}

const s9eHelperHost = 's9e.github.io'

// A forum's s9e MediaEmbed helper frame, `s9e.github.io/iframe/2/{platform}.min.html#{id}`, names
// the content in its first url fragment and the helper's own settings in a second one.
export const readS9eFragment = (
  element: Element,
  context: TransformContext,
): string | undefined => {
  const src = attr(element, 'src')

  if (!parseUrlOnHosts(matchUrl(src, context), s9eHelperHost)) {
    return
  }

  return src?.split('#')[1]
}

// An object without `data` names its player in a `<param>`. One holding another player is left
// to it, since that player renders today in place of the dead plugin.
export const paramObjectSelector =
  'object:not([data]):not(:has(embed, object, iframe, video, audio, img, [data-embed-src]))'

// Legacy Flash markup nests an `<embed>` inside an `<object>`, and both match: the outer wins
// by document order and takes the inner with it.
export const embedCarrierSelector = [
  'iframe[src]',
  'embed[src]',
  'object[data]',
  paramObjectSelector,
].join(', ')

// The elements a browser plugin such as Flash ran in.
export const pluginCarrierSelector = 'embed[src], object[data]'

// Internet Explorer's Flash snippet names the player only in `<param name="movie">`. An object
// holding text shows it as the fallback today, often the rest of the post an unclosed tag took
// in, so it keeps its markup.
const readObjectUrl = (element: Element): string | undefined => {
  const data = element.getAttribute('data')

  if (data !== null) {
    return data
  }

  if (hasText(element)) {
    return
  }

  return paramValue(element, 'movie')
}

// The player url as the publisher wrote it, for the output.
export const readPublishedCarrierUrl = (element: Element): string => {
  const url = element.localName === 'object' ? readObjectUrl(element) : element.getAttribute('src')

  return url ?? ''
}

export const readCarrierUrl = (element: Element): string => {
  const url = collapseSlashRuns(fixEscapedAmpersands(readPublishedCarrierUrl(element)))

  return completeNestedQueryHost(url)
}

type MatchUrl = {
  (url: string, context: Nullish<TransformContext>): MatchedUrl
  (url: Nullish<string>, context: Nullish<TransformContext>): MatchedUrl | undefined
}

// Held off the document, so a carrier no resolver claims keeps the url its publisher wrote. Keyed
// by the context, whose hooks and base url decide the result, then by the url read.
const matchedUrls = new WeakMap<TransformContext, Map<string, MatchedUrl>>()

const applyMatcher = (url: string, context: TransformContext): MatchedUrl => {
  const { resolveUrl, matchUrl } = getUrlHooks(context)

  // A matcher that rewrites the base url would otherwise turn a bare id into a page of the site.
  if (wordOrHyphenRegex.test(url)) {
    return matchUrl(url)
  }

  // The query some platforms glue onto the path is no query to a matcher until it is opened.
  const repaired = repairUrl(url)
  const matched = matchUrl(repaired, context.baseUrl)

  // With no base url a bare id stays one. Joined to the base it would name a page of the site.
  if (matched === (resolveUrl(repaired, context.baseUrl) ?? repaired)) {
    return matchUrl(url)
  }

  return matched
}

// A url a resolver reads to recognise it, through the caller's matchUrlFn, so a resolver reads the
// url an embed or image proxy wraps once the matcher unwraps it. The resolver reads the value from
// whatever source holds it. Only for recognition: a url the resolver hands on is read as written,
// and cleanUrl cleans it.
export const matchUrl: MatchUrl = ((url: Nullish<string>, context: Nullish<TransformContext>) => {
  if (!isString(url)) {
    return
  }

  if (!context) {
    return getUrlHooks().matchUrl(url)
  }

  let urls = matchedUrls.get(context)

  if (!urls) {
    urls = new Map()
    matchedUrls.set(context, urls)
  }

  let matched = urls.get(url)

  if (matched === undefined) {
    matched = applyMatcher(url, context)
    urls.set(url, matched)
  }

  return matched
}) as MatchUrl

// A url a resolver writes into the player it builds. One on the platform's hosts is read as
// written, since the matcher's answer stays out of the output, and a wrapped one as the matcher
// opens it.
export const parseWrittenUrlOnHosts = (
  url: Nullish<string>,
  matched: Nullish<MatchedUrl>,
  hosts: string | ReadonlyArray<string>,
): URL | undefined => {
  return parseUrlOnHosts(getUrlHooks().matchUrl(url), hosts) ?? parseUrlOnHosts(matched, hosts)
}

// The host a url written inside another one sits on when it names none. A carrier that names none
// either was parsed against the placeholder, so the page's base url stands in.
export const getNestedBaseUrl = (
  outer: URL,
  context: TransformContext | undefined,
): string | undefined => {
  return outer.origin === placeholderBaseUrl ? context?.baseUrl : outer.origin
}

// A url a resolver reads out of another url's query, to recognise it.
export const matchNestedUrl = (
  url: Nullish<string>,
  outer: URL,
  context: TransformContext | undefined,
): MatchedUrl | undefined => {
  if (!url) {
    return
  }

  return getUrlHooks(context).matchUrl(completeNestedHost(url), getNestedBaseUrl(outer, context))
}

// The same url handed to the output, which knows only the page's base url.
export const resolveNestedUrl = (
  url: Nullish<string>,
  outer: URL,
  context: TransformContext | undefined,
): string | undefined => {
  if (!url) {
    return
  }

  return resolveOrKeepUrl(completeNestedHost(url), context, getNestedBaseUrl(outer, context))
}

// The url a resolver hands back whole, read from the carrier as written: the matcher may unwrap a
// proxy or drop a prefix the output keeps, and the output step cleans it through `cleanUrlFn`. A
// url the resolver built itself, with no carrier, stands as given.
export const readWrittenCarrierUrl = (url: URL, element: Nullish<Element>): string => {
  return element ? repairUrl(readCarrierUrl(element)) : url.href
}

// The matched carrier url, parsed, when it sits on one of the hosts.
export const readCarrierUrlOnHosts = (
  element: Element,
  hosts: string | ReadonlyArray<string>,
  context: TransformContext,
  isOnHost?: (url: URL, hosts: string | ReadonlyArray<string>) => boolean,
): URL | undefined => {
  return parseUrlOnHosts(matchUrl(readCarrierUrl(element), context), hosts, isOnHost)
}

type ResolverOptions = {
  // Deep handling, and imgflip, whose own snippet writes each GIF's box: the carrier's declared
  // box replaces the resolver's size. Pass it on a carrier the publisher sized for the player that
  // loads, never on a retired tool's or dead route's.
  readCarrierSize?: boolean
  // A url resolver matches its hosts and their subdomains. Pass `isHostOf` where a subdomain of
  // the platform serves files or machinery instead of the player.
  isOnHost?: (url: URL, hosts: string | ReadonlyArray<string>) => boolean
}

// A resolver whose selector names the platform's own markup.
export const createMarkupEmbedResolver = (
  selector: string,
  extract: (
    element: Element,
    context: TransformContext,
  ) => (EmbedResolverResult & Companions) | undefined,
  options: ResolverOptions = {},
): WidgetResolver => {
  return {
    step: 'block',
    kind: 'embed',
    selector,
    extract: (element, context) => {
      return decideSize(element, extract(element, context), options.readCarrierSize)
    },
  }
}

// A forum's s9e MediaEmbed helper frame for one platform, composed into that platform's own url.
export const createS9eEmbedResolver = (
  platform: string,
  compose: (fragment: string) => EmbedResolverResult | undefined,
): WidgetResolver => {
  return createMarkupEmbedResolver(
    `iframe[data-s9e-mediaembed="${platform}"]`,
    (element, context) => {
      const fragment = readS9eFragment(element, context)

      if (!fragment) {
        return
      }

      return compose(fragment)
    },
  )
}

// What a carrier says about its size: the dimensions it declares, or the ratio a responsive
// wrapper implies when it declares none. Never both, which is the rule the placeholder carries too.
type EmbedSize = Pick<EmbedResolverResult, 'width' | 'height' | 'ratio'>

// A zero is not a claim: `width="0"` once took the size slot off a resolver and wrote nothing.
type SizeFields = { width?: unknown; height?: unknown; ratio?: unknown }

const hasDimensions = (size: SizeFields): boolean => {
  return !!size.width || !!size.height
}

const hasSize = (size: SizeFields): boolean => {
  return hasDimensions(size) || size.ratio !== undefined
}

const decideSize = (
  element: Element,
  result: (EmbedResolverResult & Companions) | undefined,
  readCarrierSize?: boolean,
): (EmbedResolverResult & Companions) | undefined => {
  if (!result || !readCarrierSize) {
    return result
  }

  // Ancestors are read only with no resolver size: a theme's 16:9 wrapper once beat a 9:16 player.
  // BR's player is `100%` by `100%` inside a ratio box the publisher sized.
  const wrapperDepth = hasSize(result) && !isPercentageSized(element) ? 0 : undefined
  const declared = getEmbedSize(element, wrapperDepth)

  // A lone width reserves no space, so it never outranks a resolver's ratio or height.
  const loneWidth = !!declared.width && !declared.height && !declared.ratio

  if (!hasSize(declared) || (loneWidth && hasSize(result))) {
    return result
  }

  // Never merged: a publisher's width beside a resolver's height is a box nobody measured.
  const {
    width: _width,
    height: _height,
    ratio: _ratio,
    ratioHeightOffset: _ratioHeightOffset,
    ...rest
  } = result

  return { ...rest, ...declared }
}

export const getEmbedSize = (element: Element, wrapperDepth?: number): EmbedSize => {
  const shapeRatio = getStylePairRatio(element)

  if (shapeRatio) {
    return { ratio: shapeRatio }
  }

  const dimensions = getElementDimensions(element)

  const pairRatio = getPairRatio(dimensions.width, dimensions.height)

  if (pairRatio) {
    return { ratio: pairRatio }
  }

  // `width="0" height="360"` claims a height only, and Flickr renders nothing for a zero width.
  const size = trimObject(dimensions, { keep: Boolean })

  if (size) {
    return size
  }

  const ratio = getWrapperRatio(element, wrapperDepth)

  return ratio ? { ratio } : {}
}

// The write side of getEmbedSize: a size onto an element as real HTML attributes, each half only
// where it exists, since a fluid-width player states a height and nothing else.
export const setDimensions = (
  element: Element,
  size: Pick<EmbedResolverResult, 'width' | 'height'>,
): void => {
  if (size.width) {
    element.setAttribute('width', String(size.width))
  }

  if (size.height) {
    element.setAttribute('height', String(size.height))
  }
}

const unfilledTemplateRegex = /[/=]\$\d+(?=[/?&#]|$)/

// An iframe's `title` is the one field a publisher's snippet states that the url does not carry.
export const createUrlEmbedResolver = (
  hosts: Array<string>,
  extract: ResolveUrlEmbed,
  options: ResolverOptions = {},
): WidgetResolver => {
  return {
    step: 'block',
    kind: 'embed',
    selector: embedCarrierSelector,
    extract: (element, context) => {
      const src = matchUrl(readCarrierUrl(element), context)
      const url = parseUrlOnHosts(src, hosts, options.isOnHost)

      // A script that never filled its template, `embed/$1`, names no item, and its frame stays
      // as written.
      if (!url || unfilledTemplateRegex.test(src)) {
        return
      }

      return decideSize(element, extract(url, element, context), options.readCarrierSize)
    },
  }
}

const playerResolverKinds: Array<WidgetResolver['kind']> = ['embed', 'media']

export const isEmbedOrMediaResolver = (resolver: WidgetResolver): boolean => {
  return playerResolverKinds.includes(resolver.kind)
}

// True when one of the resolvers claims the iframe, the same test convertWidgets makes, so only
// an iframe that would become a placeholder or a recovered media element passes.
export const isResolvedIframe = async (
  iframe: Element,
  resolvers: ReadonlyArray<WidgetResolver>,
  context: TransformContext,
): Promise<boolean> => {
  for (const resolver of resolvers) {
    if (iframe.matches(resolver.selector) && (await resolver.extract(iframe, context))) {
      return true
    }
  }

  return false
}

export const isMediaResult = (result: WidgetResolverResult): result is MediaResolverResult => {
  return 'tag' in result
}

// A card about another page carries its url and title, and names no player and no file.
export const isCiteResult = (result: WidgetResolverResult): result is CiteResolverResult => {
  return 'url' in result && 'title' in result && !('src' in result) && !('id' in result)
}

export const getMediaTag = (url: string): MediaResolverResult['tag'] | undefined => {
  if (isMediaWikiFilePage(url)) {
    return
  }

  if (videoFileRegex.test(url)) {
    return 'video'
  }

  if (audioFileRegex.test(url)) {
    return 'audio'
  }
}

// The player a url-keyed resolver makes of a probe frame. A media result is skipped: it names a
// file, not an embeddable player page.
export const resolveEmbedProbe = async (
  probe: Element,
  resolvers: ReadonlyArray<WidgetResolver>,
  context: TransformContext,
): Promise<EmbedResolverResult | undefined> => {
  for (const resolver of resolvers) {
    if (!isEmbedOrMediaResolver(resolver) || !probe.matches(resolver.selector)) {
      continue
    }

    const metadata = await resolver.extract(probe, context)

    if (metadata && !isMediaResult(metadata)) {
      return metadata
    }
  }
}

// The player an embed names. A player with no id names no one item.
export const toPlayerKey = (embed: EmbedResolverResult | undefined): string | undefined => {
  if (!embed?.id) {
    return
  }

  return `${embed.provider}/${embed.id}`
}

// The player a frame names, as the resolvers read it. The copy keeps a resolver from removing
// companion markup while it is asked.
export const readPlayer = async (
  frame: Element,
  resolvers: ReadonlyArray<WidgetResolver>,
  context: TransformContext,
): Promise<string | undefined> => {
  const probe = frame.cloneNode(true) as Element

  return toPlayerKey(await resolveEmbedProbe(probe, resolvers, context))
}

// Not used by the injectEnclosures probe: anything set here would change what every resolver sees.
export const createIframe = (document: Document, src: string): HTMLElement => {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('src', src)

  return iframe
}

// The one native player every pass mints, whether the media came out of the markup or out of an
// enclosure. The poster and the dimensions are written only on video, which is the only tag they
// are valid on. Urls arrive resolved: a caller knows what its own source is relative to.
export const createMediaElement = (
  document: Document,
  result: MediaResolverResult,
): HTMLElement => {
  const media = document.createElement(result.tag)
  media.setAttribute('src', result.src)
  media.setAttribute('controls', '')

  if (result.tag === 'video') {
    if (result.poster) {
      media.setAttribute('poster', result.poster)
    }

    setDimensions(media, result)
  }

  return media
}

// What every image the pipeline mints states about itself.
type ImageFields = {
  src: string
  srcset?: string
  alt?: string
  width?: number
  height?: number
}

export const createImage = (document: Document, fields: ImageFields): HTMLElement => {
  const image = document.createElement('img')
  image.setAttribute('src', fields.src)

  if (fields.srcset) {
    image.setAttribute('srcset', fields.srcset)
  }

  if (fields.alt) {
    image.setAttribute('alt', fields.alt)
  }

  setDimensions(image, fields)

  return image
}

// An <img>, an <audio> and a <video> have nowhere of their own to show a human-readable caption.
// The caption is text, or the nodes of a caption the feed wrote with its own markup.
export const createCaptionedFigure = (
  document: Document,
  element: Element,
  caption: string | Array<Node>,
): HTMLElement => {
  const figure = document.createElement('figure')
  const figcaption = document.createElement('figcaption')

  figcaption.append(...coerceArray<Node | string>(caption))
  figure.append(element, figcaption)

  return figure
}

export const createLink = (document: Document, href: string, text = href): HTMLElement => {
  const link = document.createElement('a')
  link.setAttribute('href', href)
  link.textContent = text

  return link
}

// A platform that publishes a canonical static render of something it would otherwise show in a
// player: Datawrapper's chart png, Giphy's gif. The render goes inline where a reader sees it at
// once, and the interactive version stays one click away on the platform's own page.
export const createLinkedImage = (
  document: Document,
  fields: ImageFields & { href: string },
): HTMLElement => {
  const link = document.createElement('a')
  link.setAttribute('href', fields.href)
  link.appendChild(createImage(document, fields))

  return link
}

// Every write lays the kind's attributes out again in the key order of `fields`, then any the
// element already had that `fields` does not name. linkedom puts a new attribute first and jsdom
// last, so the attributes are written once and, when they came out reversed, again backwards.
export const updatePlaceholder = <Type extends object>(
  element: Element,
  type: GeneratedWrapperType,
  fields: Type,
): void => {
  const prefix = `data-${type}-`
  const attributes: Array<[string, string]> = []

  // Trimming here lets resolvers pass extracted text as-is. A value that is only
  // whitespace trims to an empty string and is skipped with the other empty fields.
  for (const [key, value] of Object.entries(fields)) {
    const name = `${prefix}${key}`
    const cleaned = isString(value) ? value.trim() : value
    const kept = cleaned ? String(cleaned) : element.getAttribute(name)

    if (kept !== null) {
      attributes.push([name, kept])
    }
  }

  for (const name of element.getAttributeNames()) {
    if (name.startsWith(prefix) && !attributes.some(([written]) => written === name)) {
      attributes.push([name, element.getAttribute(name) ?? ''])
    }
  }

  const write = (ordered: Array<[string, string]>) => {
    for (const [name] of ordered) {
      element.removeAttribute(name)
    }

    for (const [name, value] of ordered) {
      element.setAttribute(name, value)
    }
  }

  write(attributes)

  const names = element.getAttributeNames().filter((name) => name.startsWith(prefix))

  if (names.length > 1 && names[0] !== attributes[0][0]) {
    write([...attributes].reverse())
  }
}

export const createPlaceholder = <Type extends object>(
  document: Document,
  type: GeneratedWrapperType,
  fields: Type,
): HTMLElement => {
  const element = document.createElement('div')
  updatePlaceholder(element, type, fields)

  return element
}

// Key order is the attribute order, the order EmbedResolverResult declares its fields in.
export const normalizeEmbedFields = (
  metadata: Partial<EmbedResolverResult>,
): Record<string, string | undefined> => {
  const params = composeQuery(metadata.params).slice(1)

  return {
    provider: metadata.provider,
    id: metadata.id,
    src: metadata.src,
    params: params || undefined,
    url: metadata.url,
    thumbnail: metadata.thumbnail,
    width: metadata.width ? String(metadata.width) : undefined,
    height: metadata.height ? String(metadata.height) : undefined,
    ratio: metadata.ratio,
    'ratio-height-offset': metadata.ratioHeightOffset
      ? String(metadata.ratioHeightOffset)
      : undefined,
    title: metadata.title,
    description: metadata.description,
    author: metadata.author,
    avatar: metadata.avatar,
    publisher: metadata.publisher,
    date: metadata.date,
    duration: metadata.duration ? String(metadata.duration) : undefined,
  }
}

// The size slot is cleared whole: an enricher's width once sat beside a resolver's height.
export const updateEmbedPlaceholder = (
  element: Element,
  metadata: Partial<EmbedResolverResult>,
): void => {
  const fields = normalizeEmbedFields(metadata)

  if (hasSize(fields)) {
    element.removeAttribute('data-embed-width')
    element.removeAttribute('data-embed-height')
    element.removeAttribute('data-embed-ratio')
    element.removeAttribute('data-embed-ratio-height-offset')
  }

  if (hasDimensions(fields)) {
    fields.ratio = undefined
  }

  if (!fields.ratio) {
    fields['ratio-height-offset'] = undefined
  }

  updatePlaceholder(element, 'embed', fields)
}

type CleanableResult = { provider?: string; title?: string; description?: string }

const stripPrefix = (value: string, prefix: string): string => {
  return startsWithAnyOf(value, prefix) ? value.slice(prefix.length) : value
}

// A field the platform's snippet may have filled with its own label rather than the item's.
const cleanField = (
  result: CleanableResult,
  field: FieldCleaner['field'],
  context: TransformContext,
): string | undefined => {
  let value = result[field]

  for (const cleaner of context.fieldCleaners) {
    if (!value || cleaner.provider !== result.provider || cleaner.field !== field) {
      continue
    }

    if (cleaner.drop && isAnyOf(value, cleaner.drop)) {
      return
    }

    if (cleaner.strip) {
      value = trimString(stripPrefix(value, cleaner.strip))
    }
  }

  return value
}

// Both fields a cleaner reaches, on any result keyed by a provider. A result with no provider,
// a media result, passes through as it is.
export const cleanResultFields = <Result extends CleanableResult>(
  result: Result,
  context: TransformContext,
): Result => {
  return {
    ...result,
    title: cleanField(result, 'title', context),
    description: cleanField(result, 'description', context),
  }
}

export const prepareEmbedMetadata = (
  metadata: Partial<EmbedResolverResult>,
  context: TransformContext,
): Partial<EmbedResolverResult> => {
  return {
    ...cleanResultFields(metadata, context),
    src: cleanLoadedUrl(metadata.src, context),
    url: cleanLoadedUrl(metadata.url, context),
    thumbnail: cleanUrl(metadata.thumbnail, context),
    avatar: cleanUrl(metadata.avatar, context),
    date: parseOrKeepDate(metadata.date, context.parseDateFn),
  }
}

export const createEmbedPlaceholder = (
  document: Document,
  metadata: Partial<EmbedResolverResult>,
): HTMLElement => {
  const element = document.createElement('div')
  updateEmbedPlaceholder(element, metadata)

  return element
}

// Key order is the attribute order, the order CiteResolverResult declares its fields in.
export const normalizeCiteFields = (
  result: Partial<CiteResolverResult>,
): Record<string, string | undefined> => {
  return {
    provider: result.provider,
    url: result.url,
    title: result.title,
    description: result.description,
    caption: result.caption,
    author: result.author,
    publisher: result.publisher,
    date: result.date,
    icon: result.icon,
    thumbnail: result.thumbnail,
    kind: result.kind,
  }
}

// Tumblr, Substack, Discourse, XenForo, Tistory and Paragraph carry the card url in an attribute
// or a JSON blob, still inside the publisher's redirect wrapper.
// Unlike an embed's, the url is kept unresolved: a card with a dead link still reads as text.
export const prepareCiteMetadata = (
  metadata: Partial<CiteResolverResult>,
  context: TransformContext,
): Partial<CiteResolverResult> => {
  return {
    ...cleanResultFields(metadata, context),
    url: cleanUrl(metadata.url, context),
    icon: cleanUrl(metadata.icon, context),
    thumbnail: cleanUrl(metadata.thumbnail, context),
    date: parseOrKeepDate(metadata.date, context.parseDateFn),
  }
}

export const updateCitePlaceholder = (
  element: Element,
  result: Partial<CiteResolverResult>,
): void => {
  updatePlaceholder(element, 'cite', normalizeCiteFields(result))
}

export const createCitePlaceholder = (
  document: Document,
  result: Partial<CiteResolverResult>,
): HTMLElement => {
  return createPlaceholder(document, 'cite', normalizeCiteFields(result))
}

type FileFields = {
  url: string
  name: string
  type?: string
  size?: number
}

// A file the reader downloads, never frames.
export const createFilePlaceholder = (document: Document, fields: FileFields): HTMLElement => {
  return createPlaceholder(document, 'file', {
    url: fields.url,
    name: fields.name,
    type: fields.type,
    size: fields.size ? String(fields.size) : undefined,
  })
}

// The pass both placeholder kinds run for enrichment: read a ref off every placeholder in the
// document, hand the whole set to the caller's enricher in one call, and write the answers back by
// position. A placeholder with no ref, or with no answer, stays as the resolver built it.
export const createPlaceholderEnricher = <TRef, TData>(
  selector: string,
  readRef: (element: Element) => TRef | undefined,
  enrich: (refs: Array<TRef>) => MaybePromise<Array<TData | undefined>>,
  update: (element: Element, data: TData) => void,
): ReturnType<DomTransform> => {
  return async (document) => {
    const placeholders: Array<Element> = []
    const refs: Array<TRef> = []

    for (const placeholder of document.querySelectorAll(selector)) {
      const ref = readRef(placeholder)

      if (ref) {
        placeholders.push(placeholder)
        refs.push(ref)
      }
    }

    if (!refs.length) {
      return
    }

    const enriched = await enrich(refs)

    for (const [index, placeholder] of placeholders.entries()) {
      const data = enriched[index]

      if (data) {
        update(placeholder, data)
      }
    }
  }
}
