import {
  coerceNumber,
  getQueryParam,
  isAnyOf,
  isLooseMatch,
  isNonEmptyString,
  isPresent,
  type Nullish,
  parseJson,
  startsWithAnyOf,
} from 'trousse'
import type { ScopedAttribute } from '../types.js'
import * as styles from './styles.js'
import { foldEscapedAmpersands, isUrlShaped } from './urls.js'

// Linkedom mis-types Node as `() => void` in facades.d.ts (WebReflection/linkedom#167).
export const Node = { ELEMENT_NODE: 1, TEXT_NODE: 3, COMMENT_NODE: 8 } as const

// NodeFilter is not globally available in Bun. These are the DOM-spec constants.
export const NodeFilter = { SHOW_ELEMENT: 0x1, SHOW_TEXT: 0x4, SHOW_COMMENT: 0x80 } as const

// `dialog` closes a paragraph too but stays out. A dialog without `open` hides what it holds, and
// only as an inline element do the blocks inside it get hoisted out where they render.
export const blockElements = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'center',
  'dd',
  'details',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'li',
  'listing',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'plaintext',
  'pre',
  'search',
  'section',
  'summary',
  'table',
  'ul',
  'xmp',
])

// Elements whose content the HTML parser reads as text, not markup: a parser can keep it as one
// text node, so a transform writing an element into it writes markup a browser shows as text.
export const rawTextElements = [
  'iframe',
  'noembed',
  'noframes',
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
]

// The first descendant matching `selector`, or the first one also satisfying `predicate`.
// The predicate form replaces `Array.from(element.querySelectorAll(…)).find(…)`: it builds
// no intermediate array and stops at the first match.
export const find = (
  element: Nullish<Element>,
  selector: string,
  predicate?: (node: Element) => boolean,
): Element | undefined => {
  if (!element) {
    return
  }

  if (!predicate) {
    return element.querySelector(selector) ?? undefined
  }

  for (const node of element.querySelectorAll(selector)) {
    if (predicate(node)) {
      return node
    }
  }
}

// The trimmed value, or undefined when only Unicode whitespace or a byte-order mark is left.
const trimText = (value: Nullish<string>): string | undefined => {
  const trimmed = value?.trim()

  if (!isNonEmptyString(trimmed)) {
    return
  }

  return trimmed
}

export const text = (node: Nullish<Node>, selector?: string): string | undefined => {
  const target = selector ? find(isElement(node) ? node : undefined, selector) : node

  return trimText(target?.textContent)
}

// Text of the element's direct text-node children only, ignoring text inside nested elements.
export const textNode = (element: Nullish<Element>): string | undefined => {
  if (!element) {
    return
  }

  let result = ''

  for (const node of element.childNodes) {
    if (isText(node)) {
      result += node.textContent ?? ''
    }
  }

  return trimText(result)
}

// Several platforms configure a player from an inline <script> beside it, with no iframe.
// An earlier pass wraps a bare script in a <p>, so the player's sibling may be that paragraph.
// Where one item holds several players, each script names its container, so the id pairs them.
export const findConfigScript = (element: Element): Element | undefined => {
  const sibling = element.nextElementSibling

  if (sibling?.localName === 'script') {
    return sibling
  }

  const wrapped = sibling?.querySelector('script')

  if (wrapped) {
    return wrapped
  }

  if (!element.id) {
    return
  }

  for (const script of element.parentElement?.querySelectorAll('script') ?? []) {
    if (script.textContent?.includes(element.id)) {
      return script
    }
  }
}

export const attr = (element: Nullish<Element>, name: string): string | undefined => {
  return trimText(element?.getAttribute(name))
}

// Whether a scoped attribute entry reads this element: any element when it names no selector.
export const isInScope = (element: Element, entry: ScopedAttribute): boolean => {
  if (!entry.selector) {
    return true
  }

  return element.matches(entry.selector)
}

// Keeps a value read out of an attribute or a url when its shape tells it apart, such as an id
// from a route word, and drops it otherwise.
export const keepIfMatches = (value: Nullish<string>, regex: RegExp): string | undefined => {
  if (!value || !regex.test(value)) {
    return
  }

  return value
}

// The `<object>` whose params configure a carrier: the carrier itself, or the object an `<embed>`
// fallback sits in. Any wider search reads a neighbouring player's params.
const paramOwner = (element: Nullish<Element>): Element | undefined => {
  if (element?.localName === 'object') {
    return element
  }

  const parent = element?.parentElement

  if (parent?.localName === 'object') {
    return parent
  }
}

// A `.swf` carrier names what it plays in flashvars, an attribute on `<embed>` and a
// `<param name="flashvars">` under `<object>`. Brightcove and Flickr write it as a query string,
// Archive as a config blob.
export const flashVars = (element: Nullish<Element>): string | undefined => {
  return attr(element, 'flashvars') ?? paramValue(paramOwner(element), 'flashvars')
}

// A flashvars query string read as pairs, its twice-escaped `&amp;` folded.
export const parseFlashVars = (query: Nullish<string>): URLSearchParams => {
  return new URLSearchParams(foldEscapedAmpersands(query ?? ''))
}

// One named value out of that configuration, for a carrier that names a single thing.
export const flashVar = (element: Nullish<Element>, name: string): string | undefined => {
  const params = parseFlashVars(flashVars(element))

  return getQueryParam(params, name)
}

// Publishers spell a `<param>` name in every case, so it is matched in any case.
export const paramValue = (root: Nullish<Element>, name: string): string | undefined => {
  const params = Array.from(root?.querySelectorAll('param') ?? [])
  const named = params.find((param) => isLooseMatch(attr(param, 'name'), name))

  return attr(named, 'value')
}

// Several platforms ship a whole card or widget settings as JSON in one attribute.
export const jsonAttr = <Value>(element: Nullish<Element>, name: string): Value | undefined => {
  return parseJson<Value>(attr(element, name))
}

// SVG2 spells it `href`, SVG1 `xlink:href`.
// jsdom matches `[href]` on an element carrying only `xlink:href`, so a selector would drop SVG1.
export const svgHrefAttribute = (element: Element): string => {
  return element.hasAttribute('href') ? 'href' : 'xlink:href'
}

export const isElement = (node: Nullish<Node>): node is Element => {
  return node?.nodeType === Node.ELEMENT_NODE
}

export const isText = (node: Nullish<Node>): node is Text => {
  return node?.nodeType === Node.TEXT_NODE
}

export const isComment = (node: Nullish<Node>): node is Comment => {
  return node?.nodeType === Node.COMMENT_NODE
}

// The same test as `text`, so a node holding only a byte-order mark is empty to both.
export const hasText = (node: Nullish<Node>): boolean => {
  return isNonEmptyString(node?.textContent)
}

export const isWhitespaceText = (node: Node): boolean => {
  return isText(node) && !hasText(node)
}

export const isNonWhitespaceText = (node: Node): boolean => {
  return isText(node) && hasText(node)
}

export const isBr = (node: Node): boolean => {
  return isElement(node) && node.localName === 'br'
}

export const isSkippable = (node: Node): boolean => {
  return isWhitespaceText(node) || isBr(node) || isComment(node)
}

export const isBlockElement = (node: Node): boolean => {
  return isElement(node) && blockElements.has(node.localName)
}

export const isEmptyElement = (element: Element): boolean => {
  return element.children.length === 0 && !hasText(element)
}

// linkedom takes a <!DOCTYPE> met in a fragment as the document's doctype and splices it into the
// document's node list, leaving a null sibling the next query throws on. A browser ignores it.
const doctypeRegex = /<!doctype\b[^>]*>/gi

// Parses markup that did not come from the document, such as decoded text or a feed field.
export const setInnerHtml = (element: Element, html: string): void => {
  element.innerHTML = html.replace(doctypeRegex, '')
}

const removableWrappers = ['a', 'figure']

// Remove an element along with any wrapper it leaves empty, so a removed image doesn't leave a
// dangling link or empty figure behind.
export const removeWithEmptyWrappers = (element: Element): void => {
  let current: Element | null = element

  while (current) {
    const parent: Element | null = current.parentElement
    current.remove()

    if (!parent || !removableWrappers.includes(parent.localName)) {
      break
    }

    if (!isEmptyElement(parent)) {
      break
    }

    current = parent
  }
}

// Embedded media that readers render on its own line, so it breaks the flow like
// a block does even though HTML defaults it to inline.
export const mediaElements = ['audio', 'embed', 'iframe', 'img', 'object', 'picture', 'video']

export const mediaSelector = [...mediaElements].join(', ')

export const headingSelector = 'h1, h2, h3, h4, h5, h6'

// Flow containers whose direct children a paragraph pass regroups.
export const processContainersSelector =
  'body, div, blockquote, td, li, article, section, main, header, footer, aside'

export const isMediaElement = (node: Node): boolean => {
  return isElement(node) && mediaElements.includes(node.localName)
}

// No img or picture here: a poster beside a parked media url would otherwise count as a player.
export const playableElements = ['audio', 'embed', 'iframe', 'object', 'source', 'video']

// Elements whose entity-escaped contents are intentional text, such as a tutorial showing `<img>`,
// and raw-text elements a browser never reads as markup.
export const opaqueElements = new Set([
  'code',
  'kbd',
  'noscript',
  'pre',
  'samp',
  ...rawTextElements,
])

export const collectTextNodes = (
  root: Node,
  shouldPruneElement: (element: Element) => boolean,
): Array<Node> => {
  const result: Array<Node> = []
  const stack: Array<Node> = [root]

  while (stack.length > 0) {
    const node = stack.pop() as Node

    if (isText(node)) {
      result.push(node)
      continue
    }

    if (isElement(node) && shouldPruneElement(node)) {
      continue
    }

    const children = node.childNodes

    for (let index = children.length - 1; index >= 0; index--) {
      stack.push(children[index])
    }
  }

  return result
}

export const hasAncestorWithTagName = (node: Node, tagSet: Set<string>, stopAt?: Node): boolean => {
  let ancestor = node.parentNode as Element | null

  while (ancestor !== null && ancestor !== stopAt) {
    if (isElement(ancestor) && tagSet.has(ancestor.localName)) {
      return true
    }
    ancestor = ancestor.parentNode as Element | null
  }

  return false
}

// The first sibling after the node that is not whitespace or a `<br>`.
export const findNextContentSibling = (node: Node): ChildNode | undefined => {
  let sibling = node.nextSibling

  while (sibling && (isWhitespaceText(sibling) || isBr(sibling))) {
    sibling = sibling.nextSibling
  }

  return sibling ?? undefined
}

// Contexts where inline content sits directly, so wrapping it in a <p> would be
// wrong (captions, anchors, headings, raw-text blocks).
export const inlineHostTags = new Set([
  'pre',
  'code',
  'figcaption',
  'a',
  'picture',
  'caption',
  'summary',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
])

// Figure is here so a bare caption gets a <p>. A <br> run inside one needs no paragraph, so
// convertBreaksToParagraphs leaves it out.
export const paragraphContainersSelector = `${processContainersSelector}, figure`

// Wrappers unwrapWrappers later dissolves into a flow root. Their inline content
// would otherwise become bare text, so even a single full-container run is wrapped.
export const dissolvingTags = ['div', 'article', 'section', 'main', 'header', 'footer']

// Persistent containers whose single-run inline content still needs paragraphs:
// body as the root flow, figure so its bare text (often a caption div dissolved
// by unwrapWrappers) gets an element to carry caption spacing and styling.
export const alwaysWrapTags = ['body', 'figure']

// Standalone media or a placeholder at a run's edge (bare or wrapped in a textless anchor/span)
// renders as a block of its own. Pulling it into the text's paragraph would glue
// the text to it and hide it from media-specific styling.
export const isMediaBoundary = (node: Node): boolean => {
  if (isText(node)) {
    return !hasText(node)
  }

  if (!isElement(node)) {
    return true
  }

  if (hasText(node)) {
    return false
  }

  return (
    node.matches(mediaSelector) ||
    node.querySelector(mediaSelector) !== null ||
    node.querySelector(placeholderSelector) !== null
  )
}

// The index past a run of two or more <br> starting at `index`, whitespace between them
// allowed, or `index` itself when no such run starts there.
const skipBreakRun = (children: Array<ChildNode>, index: number): number => {
  if (!isBr(children[index])) {
    return index
  }

  let count = 0
  let next = index

  while (next < children.length && (isBr(children[next]) || isWhitespaceText(children[next]))) {
    if (isBr(children[next])) {
      count++
    }

    next++
  }

  return count >= 2 ? next : index
}

const trimMediaBoundaries = (run: Array<ChildNode>): Array<ChildNode> => {
  let start = 0
  let end = run.length

  while (start < end && isMediaBoundary(run[start])) {
    start++
  }

  while (end > start && isMediaBoundary(run[end - 1])) {
    end--
  }

  return run.slice(start, end)
}

const pushParagraphsOf = (element: Element, paragraphs: Array<Array<ChildNode>>): void => {
  for (const paragraph of element.querySelectorAll('p')) {
    paragraphs.push(Array.from(paragraph.childNodes))
  }
}

// A container's runs, split where a block or a run of <br> stands, and the paragraphs inside
// its children. A run becomes a paragraph only where the paragraph passes would wrap it.
const collectContainerParagraphs = (
  container: Element,
  paragraphs: Array<Array<ChildNode>>,
): void => {
  const children = Array.from(container.childNodes)
  const runs: Array<Array<ChildNode>> = []
  let run: Array<ChildNode> = []
  let isSplit =
    dissolvingTags.includes(container.localName) || alwaysWrapTags.includes(container.localName)
  let index = 0

  while (index < children.length) {
    const next = skipBreakRun(children, index)

    if (next > index) {
      runs.push(run)
      run = []
      isSplit = true
      index = next
      continue
    }

    const child = children[index]
    index++

    if (isBlockElement(child)) {
      runs.push(run, [child])
      run = []
      isSplit = true
      continue
    }

    run.push(child)
  }

  runs.push(run)

  for (const nodes of runs) {
    const [first] = nodes

    if (nodes.length === 1 && isElement(first) && isBlockElement(first)) {
      collectElementParagraphs(first, paragraphs)
      continue
    }

    if (isSplit && nodes.some((node) => !isComment(node) && hasText(node))) {
      paragraphs.push(trimMediaBoundaries(nodes))
    }

    for (const node of nodes) {
      if (isElement(node)) {
        collectElementParagraphs(node, paragraphs)
      }
    }
  }
}

const collectElementParagraphs = (element: Element, paragraphs: Array<Array<ChildNode>>): void => {
  // A <p> holds a nested one only where the paragraph passes wrapped a run around a block.
  if (element.localName === 'p') {
    paragraphs.push(Array.from(element.childNodes))
    pushParagraphsOf(element, paragraphs)
    return
  }

  if (inlineHostTags.has(element.localName)) {
    pushParagraphsOf(element, paragraphs)
    return
  }

  if (element.matches(paragraphContainersSelector)) {
    collectContainerParagraphs(element, paragraphs)
    return
  }

  for (const child of element.children) {
    collectElementParagraphs(child, paragraphs)
  }
}

// The element's paragraphs in document order, each as its nodes: every <p>, and every inline
// run of text that convertBreaksToParagraphs and wrapBareInlineInParagraphs would wrap in one.
export const collectParagraphs = (element: Element): Array<Array<ChildNode>> => {
  const paragraphs: Array<Array<ChildNode>> = []

  if (hasAncestorWithTagName(element, inlineHostTags)) {
    pushParagraphsOf(element, paragraphs)

    return paragraphs
  }

  collectElementParagraphs(element, paragraphs)

  return paragraphs
}

// The selector engine jsdom uses refuses anything over 2048 characters, and the default
// non-content list is longer than that, so a caller queries one batch at a time.
const maxSelectorLength = 2000

export const batchSelectors = (selectors: ReadonlyArray<string>): Array<string> => {
  const batches: Array<Array<string>> = []
  let batch: Array<string> = []
  let length = maxSelectorLength

  for (const selector of selectors) {
    if (length + selector.length + 1 > maxSelectorLength) {
      batch = []
      batches.push(batch)
      length = 0
    }

    batch.push(selector)
    length += selector.length + 1
  }

  return batches.map((batch) => batch.join(','))
}

export const generatedWrapperTypes = ['embed', 'cite', 'file', 'table', 'pre'] as const

export type GeneratedWrapperType = (typeof generatedWrapperTypes)[number]

// The trailing dash keeps a publisher's `data-preview` or `data-embedly-card` from matching.
const generatedWrapperPrefixes = generatedWrapperTypes.map((type) => `data-${type}-`)

export const isGeneratedWrapper = (element: Element): boolean => {
  // wrapTablesForScroll marks its wrapper with a bare `data-table`.
  if (element.hasAttribute('data-table')) {
    return true
  }

  return element.getAttributeNames().some((name) => startsWithAnyOf(name, generatedWrapperPrefixes))
}

// A frame no resolver claims keeps its src as an embed placeholder with no provider.
export const placeholderSelectors = [
  '[data-embed-provider]',
  '[data-embed-src]',
  '[data-cite-provider]',
  '[data-file-url]',
]

export const placeholderSelector = placeholderSelectors.join(', ')

// The reader renders a placeholder as a player or a card on its own line, as it does media.
export const isPlaceholder = (node: Node): boolean => {
  return isElement(node) && node.matches(placeholderSelector)
}

// A player url or embed attribute states `200`, or `200px` where the publisher wrote the unit.
// Not shared with dimensionAttribute: removeTrackingPixels needs 0, 1 and 2 to parse there.
const pixelSizeRegex = /^(\d{1,5})(?:px)?$/

// A digit count in the regex would pass `007` and `0000`, the values the bound exists to reject.
const minimumPixelSize = 10
const maximumPixelSize = 9999

export const parsePixelSize = (value: Nullish<string>): number | undefined => {
  const digits = pixelSizeRegex.exec(value?.trim() ?? '')?.[1]

  if (!digits) {
    return
  }

  const size = Number(digits)

  if (size < minimumPixelSize || size > maximumPixelSize) {
    return
  }

  return size
}

// A browser reads `height="900px"` and `height="900pt"` alike as 900 pixels. Editor output often
// writes `width=""`, which states no dimension.
// Nothing is matched ahead of the unit: an unbounded run there is quadratic on a long attribute.
const trailingUnitRegex = /[a-z]{1,6}\s*$/i

// A browser ignores a negative size. Zero stays: removeTrackingPixels reads a 0x0 image.
const dimensionAttribute = (element: Element, name: string): number | undefined => {
  const size = coerceNumber(element.getAttribute(name)?.replace(trailingUnitRegex, ''))

  if (size === undefined || size < 0) {
    return
  }

  return size
}

// Squarespace stamps `data-image-dimensions="2500x1695"`, and on its gallery `img.thumb-image`
// that is the only place the size exists.
const imageDimensionsRegex = /^\s*([0-9]+)\s*x\s*([0-9]+)\s*$/i

const pixelUnitRegex = /px\s*$/i

// Beside an `auto` size the element scales, and the attribute pair is the shape it keeps.
const isScaled = (element: Element): boolean => {
  return styles.keyword(element, 'width') === 'auto' || styles.keyword(element, 'height') === 'auto'
}

// An inline pixel length overrides the attribute, as in the browser's cascade. A unitless length
// is invalid CSS, and `height: 0px` hides a frame until a script sizes it, so beside either the
// attribute stands.
const styledDimension = (element: Element, name: 'width' | 'height'): number | undefined => {
  const size = dimensionAttribute(element, name)
  const declared = styles.declarations(element)[name]

  if (size === undefined || !declared || !pixelUnitRegex.test(declared) || isScaled(element)) {
    return size
  }

  const pixels = coerceNumber(styles.pixels(element, name))

  if (!pixels) {
    return size
  }

  return pixels
}

// WordPress writes `width="300" height="150"` beside `style="width:100%;height:600px"`, which
// draws 600 tall across the column, so the percentage names no width. With no height beside it,
// the width attribute is the only size left, and an unsized image on a beacon host is removed.
const isFluidWidth = (element: Element): boolean => {
  const { width, height } = styles.declarations(element)

  if (!width || !percentageLengthRegex.test(width)) {
    return false
  }

  if (height) {
    return pixelUnitRegex.test(height)
  }

  return dimensionAttribute(element, 'height') !== undefined
}

export type ElementDimensions = { width?: number; height?: number }

export const getElementDimensions = (element: Element): ElementDimensions => {
  // `width: 1px; min-width: 100%` fills the container as well, and names no size either.
  const isContainerWide =
    isFluidWidth(element) || styles.declarations(element)['min-width'] === '100%'
  const width = isContainerWide ? undefined : styledDimension(element, 'width')
  const height = styledDimension(element, 'height')

  if (width !== undefined && height !== undefined) {
    return { width, height }
  }

  const dimensions = imageDimensionsRegex.exec(element.getAttribute('data-image-dimensions') ?? '')
  const styleWidth = isContainerWide ? undefined : styles.pixels(element, 'width')

  return {
    width: width ?? coerceNumber(dimensions?.[1]) ?? coerceNumber(styleWidth),
    height:
      height ?? coerceNumber(dimensions?.[2]) ?? coerceNumber(styles.pixels(element, 'height')),
  }
}

// How many ancestors above the element to also check for a responsive wrapper.
const maxWrapperAncestorDepth = 3

const paddingPercentRegex = /^([\d.]+)%$/
const whitespaceRegex = /\s+/
const wpEmbedAspectRegex = /wp-embed-aspect-(?<width>\d+)-(?<height>\d+)/

// Some embed wrappers write the hack as `padding: 0 0 56.25%` or `padding: 56.25% 0 0 0`, where
// only the three and four value forms give the top and the bottom values of their own.
const shorthandSide = (declarations: styles.Declarations, index: 0 | 2): string | undefined => {
  const padding = declarations.padding

  if (!padding || padding.includes('(')) {
    return
  }

  const sides = padding.split(whitespaceRegex)

  if (sides.length < 3) {
    return
  }

  return sides[index]
}

// Ordered by trust, the max-width pair last: it infers a ratio the others state outright.
const elementRatioSources: Array<(element: Element) => string | undefined> = [
  // CSS allows `auto` beside the ratio, on either side.
  (element) => {
    const ratio = styles.declarations(element)['aspect-ratio']

    if (!ratio) {
      return
    }

    const stated = ratio.split(whitespaceRegex).filter((token) => !isAnyOf(token, 'auto'))

    return parseRatio(stated.join(' '))
  },

  // WordPress responsive embeds carry the ratio as a class (`wp-embed-aspect-16-9`),
  // styled by an external stylesheet feedsweep never sees. The class itself encodes it.
  (element) => {
    const aspect = wpEmbedAspectRegex.exec(element.getAttribute('class') ?? '')?.groups

    if (!aspect) {
      return
    }

    return parseRatio(`${aspect.width}:${aspect.height}`)
  },

  // The legacy inline padding hack (`padding-bottom:56.25%`): the percent is the
  // inverse of the ratio, bounded to keep a stray value from encoding nonsense. A wrapper that
  // pads the top zeroes the bottom (`0`, `0%`, `0px`), so only a zero bottom yields to the top.
  (element) => {
    // `parseStyles` drops a longhand that a later shorthand resets, so a longhand still present
    // wins over the shorthand, as it does in the browser's cascade.
    const declarations = styles.declarations(element)
    const top = declarations['padding-top'] ?? shorthandSide(declarations, 0)
    let padding = declarations['padding-bottom'] ?? shorthandSide(declarations, 2)

    if (padding === undefined || Number.parseFloat(padding) === 0) {
      padding = top
    }

    const percent = Number(paddingPercentRegex.exec(padding ?? '')?.[1])

    if (percent > 0 && percent < 1000) {
      return formatRatio(100, percent)
    }
  },

  (element) => {
    const width = styles.pixels(element, 'max-width')
    const height = styles.pixels(element, 'max-height')

    if (!width || !height) {
      return
    }

    return parseRatio(`${width}:${height}`)
  },
]

const getElementRatio = (element: Element): string | undefined => {
  for (const source of elementRatioSources) {
    const ratio = source(element)

    if (ratio) {
      return ratio
    }
  }
}

export const getWrapperRatio = (
  element: Element,
  maxDepth = maxWrapperAncestorDepth,
): string | undefined => {
  let current: Element | null = element
  let depth = 0

  while (current && depth <= maxDepth) {
    const ratio = getElementRatio(current)

    if (ratio) {
      return ratio
    }

    const parent: Element | null = current.parentElement

    if (!parent || parent.children.length > 1) {
      break
    }

    current = parent
    depth++
  }
}

// Not reduced: CSS renders `800/600` and `4/3` alike, and every reduction needed a threshold.
export const formatRatio = (width: number, height = 1): string => {
  return `${width}/${height}`
}

// Both under 100, a pair is a ratio, not a box: AMP states one as `width="16" height="9"`.
// Both, because a fixed-height bar like archive.org's 350x30 states a real width and is a box.
const shapeCeiling = 100

export const getPairRatio = (
  width: number | undefined,
  height: number | undefined,
): string | undefined => {
  if (!width || !height || width >= shapeCeiling || height >= shapeCeiling) {
    return
  }

  return formatRatio(width, height)
}

const styleLengthRegex = /^(\d+)(?:px)?$/

const readStyleLength = (value: string | undefined): number | undefined => {
  const digits = styleLengthRegex.exec(value ?? '')?.[1]

  return digits === undefined ? undefined : Number(digits)
}

const percentageLengthRegex = /^\s*[\d.]+%\s*$/

// A browser applies `style="width:100%"` over a `width="500"` presentation attribute.
const isPercentageLength = (
  element: Element,
  declarations: styles.Declarations,
  name: string,
): boolean => {
  const value = declarations[name] ?? element.getAttribute(name)

  return isPresent(value) && percentageLengthRegex.test(value)
}

export const isPercentageSized = (element: Element): boolean => {
  const declarations = styles.declarations(element)

  return (
    isPercentageLength(element, declarations, 'width') &&
    isPercentageLength(element, declarations, 'height')
  )
}

// The inline-style spelling of the pair above. Read only where the element states no
// `width`/`height` attribute of its own, since those are the more direct claim and getEmbedSize
// puts them through the same rule.
export const getStylePairRatio = (element: Element): string | undefined => {
  if (element.hasAttribute('width') || element.hasAttribute('height')) {
    return
  }

  const declarations = styles.declarations(element)

  return getPairRatio(readStyleLength(declarations.width), readStyleLength(declarations.height))
}

const ratioRegexes = [
  /^\s*(?<width>\d+(?:\.\d+)?)\s*:\s*(?<height>\d+(?:\.\d+)?)\s*$/, // 16:9, 690 : 362
  /^\s*(?<width>\d+(?:\.\d+)?)\s*\/\s*(?<height>\d+(?:\.\d+)?)\s*$/, // 100/56, 690 / 362
  /^\s*(?<width>[\d.]+)\s*$/, // 1.77777777777778, 1.5
]

// The one string-ratio grammar: a colon or slash width:height pair, or a bare decimal
// (a pair with an implied height of 1), returned in the `W/H` spelling.
export const parseRatio = (value: string): string | undefined => {
  for (const regex of ratioRegexes) {
    const ratio = value.match(regex)?.groups

    if (!ratio) {
      continue
    }

    const width = Number(ratio.width)
    const height = ratio.height === undefined ? 1 : Number(ratio.height)

    if (Number.isFinite(width) && width > 0 && height > 0) {
      return formatRatio(width, height)
    }
  }
}

// A width or height at or below this marks a tracking pixel.
export const pixelDimensionLimit = 2

// opacity:0 stays out: off an image it is usually the first frame of a fade-in.
export const isElementHidden = (element: Element): boolean => {
  if (element.hasAttribute('hidden')) {
    return true
  }

  return (
    styles.keyword(element, 'display') === 'none' ||
    styles.keyword(element, 'visibility') === 'hidden'
  )
}

// Kept out of isElementHidden because it only means hidden on an image, where it is a
// tracking-beacon trick. Elsewhere `opacity:0` is usually the first frame of a fade-in,
// so the caller decides what it is looking at.
export const hasZeroOpacity = (element: Element): boolean => {
  return styles.number(element, 'opacity') === 0
}

// Linkedom compiles the selector on every querySelectorAll call, which this walk avoids.
export const walkElements = (
  document: Document,
  visit: (element: Element) => boolean | undefined,
): boolean => {
  const stack: Array<Element> = []
  const root = document.documentElement

  if (root) {
    stack.push(root)
  }

  while (stack.length > 0) {
    const element = stack.pop() as Element

    if (visit(element) === true) {
      return true
    }

    if (element.localName === 'template') {
      continue
    }

    for (let child = element.lastElementChild; child; child = child.previousElementSibling) {
      stack.push(child)
    }
  }

  return false
}

// The first value among lazy attributes that names a url, which a lazy-load library parks
// where the real attribute belongs.
export const getLazyValue = (
  element: Element,
  attributes: ReadonlyArray<string>,
  isUsable: (value: string) => boolean = isUrlShaped,
): string | undefined => {
  for (const attribute of attributes) {
    const value = element.getAttribute(attribute)

    if (value && isUsable(value)) {
      return value
    }
  }
}
