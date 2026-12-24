import type { CleanUrlFn, MatchUrlFn, MaybePromise, Pattern, ResolveUrlFn } from 'trousse'

export type { CleanUrlFn, MatchUrlFn, ResolveUrlFn } from 'trousse'

export type EnclosureThumbnail = {
  url: string
  width?: number
  height?: number
}

export type Enclosure = {
  url?: string
  type?: string
  medium?: string
  width?: number
  height?: number
  duration?: number
  title?: string
  description?: string
  thumbnails?: Array<EnclosureThumbnail>
  playerUrl?: string
  playerEmbed?: string
  length?: number
  isDefault?: boolean
  groupIndex?: number
}

export type EmbedResolverResult = {
  provider: string
  id?: string
  src?: string
  // Settings the publisher chose for this one embed that a reader may override, such as the
  // language of a widget's labels. They stay off `src`, so a reader can apply its own instead.
  params?: Record<string, string>
  url?: string
  thumbnail?: string
  width?: number
  height?: number
  ratio?: string
  ratioHeightOffset?: number
  title?: string
  description?: string
  author?: string
  avatar?: string
  publisher?: string
  date?: string
  duration?: number
}

// Markup beside the widget that its resolver read, removed once the widget takes its place.
export type Companions = {
  companions?: Array<ChildNode>
}

export type ResolveEmbed = (url: string, element?: Element) => EmbedResolverResult | undefined

// The reader createUrlEmbedResolver calls, handed the carrier url it already parsed.
export type ResolveUrlEmbed = (
  url: URL,
  element?: Element,
  context?: TransformContext,
) => (EmbedResolverResult & Companions) | undefined

export type EmbedRenderHint = {
  provider: string
  // The origin the player's messages arrive from, for a reader to check `event.origin` against.
  // Absent where the player is served from the publisher's own host or a Mastodon instance, and
  // the frame's own origin is the one to match.
  origin?: string
  // Query parameters the player wants on every load, not only the one after a click. A reader
  // sets each over whatever the placeholder's url carries. They stay off the url itself, since a
  // reader that draws the frame differently, or draws none, should not be handed them.
  params?: Record<string, string>
  // Query parameters that start playback, for a load that follows a person's click. They never
  // go on the placeholder's url, since a placeholder must not start on page load.
  autoplayParams?: Record<string, string>
  // Query parameters a reader sets to the frame's drawn size in CSS pixels, over whatever the
  // placeholder's url carries, when it loads the player after a click, so the player picks a size
  // that fits the frame. A reader never writes them onto the placeholder's url.
  sizeParams?: { width?: string; height?: string }
  // The `name` a reader gives the frame before it loads. A player that reads `window.name` to
  // open its message channel posts no ready message without it.
  frameName?: string
  isReady?: (data: unknown) => boolean
  // Posted once: a second post pauses a player whose play command toggles.
  requestPlay?: unknown
  requestHeight?: unknown
  // A social post has no height until it renders, so the frame posts one and the reader sizes
  // the box from it.
  readHeight?: (data: unknown) => number | undefined
}

// A label a platform's snippet writes where a real value belongs, named by the platform whose
// label it is. Entries for one provider and field run in registry order, and a drop ends the run.
// Both patterns match without regard to case: a string is compared lowercased, and a regex is
// tested against the lowercased value, so it is written lowercase.
export type FieldCleaner = {
  provider: string
  field: 'title' | 'description'
  // The whole value is chrome, so the field is dropped. A regex is anchored at both ends.
  drop?: Pattern
  // A prefix the platform puts in front of a real value, matched whatever its case.
  strip?: string
}

// What the pipeline hands an enricher. The url is what a platform's oEmbed endpoint is keyed by,
// and where a placeholder has none the id must rebuild it on its own, which is why TikTok's
// carries the handle beside the video id.
export type EmbedRef = { provider: string; id: string; url?: string; src?: string }

// Positional: one entry per embed sent, in the same order, undefined where nothing was found.
export type EnrichEmbedFn = (
  embeds: Array<EmbedRef>,
) => MaybePromise<Array<Partial<EmbedResolverResult> | undefined>>

// An attribute holding a url, read on the elements `selector` matches, or on any element that
// carries it when there is no selector.
export type ScopedAttribute = {
  attribute: string
  selector?: string
}

// A host and its subdomains, optionally narrowed to the paths `path` matches.
export type UrlPattern = {
  host: string
  path?: RegExp
}

// The relationship a citation expresses toward the linked work. Sparse: only sources that
// carry a real relationship set it (today only microformats h-cite, via its `u-*-of` class).
// Every platform card leaves it unset, meaning a plain link preview with no relationship.
export type CiteKind = 'bookmark' | 'repost' | 'like' | 'reply' | 'read' | 'listen' | 'watch'

export type CiteResolverResult = {
  provider: string
  url: string
  title: string
  description?: string
  // The embedding author's own note about the link (e.g. a Ghost bookmark figcaption),
  // as opposed to `description`, which is the linked page's preview text.
  caption?: string
  author?: string
  publisher?: string
  // An ISO timestamp where the card carries one, Substack's JSON payload, and the site's display
  // string elsewhere: Cocoon writes "2018.10.14" and dev.to "Jul 14" with no year.
  date?: string
  icon?: string
  thumbnail?: string
  kind?: CiteKind
}

export type CiteRef = { provider: string; url: string }

// Fills in the fields a card's markup does not carry, such as a Tumblr poster named by a media key.
// Positional: one entry per cite sent, in the same order, and a url cited twice gets two entries.
export type EnrichCiteFn = (
  cites: Array<CiteRef>,
) => MaybePromise<Array<Partial<CiteResolverResult> | undefined>>

export type MediaResolverResult = {
  tag: 'video' | 'audio'
  src: string
  title?: string
  poster?: string
  width?: number
  height?: number
}

export type WidgetResolverResult = EmbedResolverResult | MediaResolverResult | CiteResolverResult

// One resolver type for every widget. The step writes whatever result extract returns, so the
// result's shape decides the form, and `kind` names the one kind the resolver is meant to produce.
export type WidgetResolver = {
  // Absent reads as block, for a resolver written before the field.
  step?: 'block'
  kind: 'embed' | 'media' | 'cite'
  selector: string
  extract: (
    element: Element,
    context: TransformContext,
  ) => MaybePromise<(WidgetResolverResult & Companions) | undefined>
}

/** @deprecated Use `WidgetResolver` instead. Removed in 3.0.0. */
export type EmbedResolver = WidgetResolver

/** @deprecated Use `WidgetResolver` instead. Removed in 3.0.0. */
export type MediaResolver = WidgetResolver

/** @deprecated Use `WidgetResolver` instead. Removed in 3.0.0. */
export type CiteResolver = WidgetResolver

export type EmojiResolverResult =
  | { glyph: string } // Replaced by the text
  | { text: string } // Fallback text, wrapped in a span carrying data-emoji
  | { custom: true } // Keeps the picture, gains data-emoji
  | { image: string; alt?: string } // Becomes an image of that url, carrying data-emoji

// Undefined is a weak match with no answer, which leaves the element to the next resolver.
export type EmojiResolver = {
  kind: 'emoji'
  selector: string
  extract: (element: Element) => EmojiResolverResult | undefined
}

// The role a URL plays in the output, so safety policy and neutralization can differ:
// a `link` (anchor href) and a `media` URL (asset src) need different inert sentinels.
export type UrlRole = 'media' | 'link'

// Whether a URL is safe to emit for its role. Optional consumer policy (e.g. SSRF or a
// scheme allowlist). Feedsweep always enforces its own dangerous-scheme floor regardless.
export type IsSafeUrlFn = (url: string, type: UrlRole) => boolean

export type AssetType = 'image' | 'video' | 'audio'

export type AssetProxyFn = (url: string, type: AssetType) => MaybePromise<string | undefined>

// Normalizes a cite card's site-formatted display date (e.g. "2018.10.14") into the
// caller's preferred form. Returning undefined keeps the raw string verbatim, so an
// ambiguous or partial date stays displayed as the site wrote it.
export type ParseDateFn = (raw: string) => string | undefined

// Highlights a code block's text for a known language, returning the highlighted
// inner HTML, or undefined when the highlighter does not know the language (the
// block then stays plain). Async so consumers can plug in an async highlighter.
export type HighlightFn = (text: string, language: string) => MaybePromise<string | undefined>

export type TransformContext = {
  baseUrl?: string
  // The site page and the feed url, which also stand for the item's page: an HTML-to-Atom bridge
  // absolutizes in-page fragments against one of these, not the permalink.
  sameSiteUrls?: Array<string>
  // The feed's logo, icon and cover, which an enclosure repeats as decoration.
  feedImageUrls?: Array<string>
  enclosures?: Array<Enclosure>
  widgetResolvers: Array<WidgetResolver>
  mediaSrcAttributes: Array<ScopedAttribute>
  lazySrcAttributes: Array<string>
  lazySrcsetAttributes: Array<string>
  lazyAltAttributes: Array<string>
  lazyIframeAttributes: Array<string>
  deferredIframeSources: Array<ScopedAttribute>
  trackingUrls: Array<UrlPattern>
  emojiResolvers: Array<EmojiResolver>
  avatarImageHosts: Array<string>
  nonContentSelectors: Array<string>
  preservedPreClasses: Array<string>
  revealableSelectors: Array<string>
  fieldCleaners: Array<FieldCleaner>
  resolveUrlFn?: ResolveUrlFn
  cleanUrlFn?: CleanUrlFn
  matchUrlFn?: MatchUrlFn
  assetProxyFn?: AssetProxyFn
  isSafeUrlFn?: IsSafeUrlFn
  enrichEmbedFn?: EnrichEmbedFn
  enrichCiteFn?: EnrichCiteFn
  parseDateFn?: ParseDateFn
  highlightFn: HighlightFn
  articleTitle?: string
}

export type DomTransform = (context: TransformContext) => (document: Document) => MaybePromise<void>

export type StringTransform = (context: TransformContext) => (html: string) => MaybePromise<string>

export type ParseHtmlFn = (html: string) => MaybePromise<Document>

export type TidyContentOptions = {
  parseHtmlFn: ParseHtmlFn
  baseUrl?: string
  sameSiteUrls?: Array<string>
  feedImageUrls?: Array<string>
  enclosures?: Array<Enclosure>
  resolveUrlFn?: ResolveUrlFn // Gets the url trousse repairUrl repaired
  // Gives the form written to the output. An empty answer drops the url.
  cleanUrlFn?: CleanUrlFn
  // Cleans a url only to compare it with another, as every duplicate check and the emoji
  // recognition do. Defaults to cleanUrlFn. The output keeps the url cleanUrlFn gives.
  matchUrlFn?: MatchUrlFn
  assetProxyFn?: AssetProxyFn
  isSafeUrlFn?: IsSafeUrlFn
  enrichEmbedFn?: EnrichEmbedFn
  enrichCiteFn?: EnrichCiteFn
  parseDateFn?: ParseDateFn
  highlightFn?: HighlightFn
  articleTitle?: string
  stringTransforms?: Array<StringTransform>
  domTransforms?: Array<DomTransform>
  // Opt into the "best judgement" heuristic transforms (video-poster assignment, duplicate
  // enclosures and duplicate leading images). Ignored when `domTransforms` is set explicitly.
  heuristics?: boolean
}

/** @deprecated Use `TidyContentOptions`. Removed in 3.0.0. */
export type TransformContentOptions = TidyContentOptions
