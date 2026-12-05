import {
  composeQuery,
  encodePathSegment,
  filterQuery,
  getQueryParam,
  isAnyOf,
  isHostOf,
} from 'trousse'
import type {
  EmbedRenderHint,
  EmbedResolverResult,
  FieldCleaner,
  ResolveUrlEmbed,
} from '../types.js'
import { attr } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver } from '../utils/widgets.js'

const provider = 'kaltura'

const sizes = {
  player: { ratio: '16/9' },
}

const partnerPathRegex = /^\/p\/([^/]+)\//i

const hosts = ['kaltura.com']

// The SaaS hosts all serve the player and the thumbnail from `cdnapisec.kaltura.com`; a regional
// API host (`api.ca.kaltura.com`) serves them only itself, so the carrier's host is kept there.
const saasHosts = ['kaltura.com', 'www.kaltura.com', 'cdnapi.kaltura.com']

// The clip's start and end, as the embedIframeJs player and the embedPlaykitJs player read them.
const playbackParams = [
  'flashvars[mediaProxy.mediaPlayFrom]',
  'flashvars[mediaProxy.mediaPlayTo]',
  'kalturaSeekFrom',
  'kalturaClipTo',
]

// The session token an access-controlled entry plays with. It stays in `src` as written, and an
// entry that needs it gets no thumbnail, since the poster would need it too.
const tokenParam = 'flashvars[ks]'

// The widget an entry's access control can be tied to, as the embedIframeJs and the
// embedPlaykitJs player read it. Such an entry plays only with it, and errors without it.
const widgetParams = ['wid', 'widget_id', 'config[provider]']

type Entry = {
  partner: string
  entryId: string
  parsed: URL
}

const readEntry = (parsed: URL | undefined): Entry | undefined => {
  const partner = partnerPathRegex.exec(parsed?.pathname ?? '')?.[1]
  const entryId = getQueryParam(parsed?.searchParams, 'entry_id')

  if (!parsed || !partner || !entryId) {
    return
  }

  return {
    partner,
    entryId,
    parsed,
  }
}

// The player path names the partner and the player config. Without `iframeembed=true` the same
// route answers the auto-embed script, not a player.
const composeEmbed = ({ partner, entryId, parsed }: Entry): EmbedResolverResult => {
  const host = isHostOf(parsed, saasHosts) ? 'cdnapisec.kaltura.com' : parsed.hostname
  const query = composeQuery({ iframeembed: 'true', entry_id: entryId })
  const hasToken = getQueryParam(parsed.searchParams, tokenParam) !== undefined
  const kept = filterQuery(
    parsed,
    (name) =>
      isAnyOf(name, tokenParam) || isAnyOf(name, widgetParams) || isAnyOf(name, playbackParams),
  )
  const playback = kept.replace('?', '&')
  // The entry comes out of the query decoded, and it goes into a path.
  const entrySegment = encodePathSegment(entryId)

  return {
    provider,
    // Title and metadata sit behind a session key.
    id: `${partner}/${entryId}`,
    src: `https://${host}${parsed.pathname}${query}${playback}`,
    // The poster answers 200 `image/jpeg` for a real entry, 404 for an invented or a deleted one.
    thumbnail: hasToken
      ? undefined
      : `https://${host}/p/${partner}/thumbnail/entry_id/${entrySegment}/width/640`,
    ...sizes.player,
  }
}

export const kalturaResolveEmbed: ResolveUrlEmbed = (url, element) => {
  const entry = readEntry(url)

  if (!entry) {
    return
  }

  return { ...composeEmbed(entry), title: attr(element, 'title') }
}

// Kaltura's embedIframeJs and embedPlaykitJs iframes, which render and only lack a poster.
// The Flash-era `index.php/kwidget/…` and `extwidget/embedIframe/…` routes have lost their
// player libraries, and the entry alone does not mint a working player.
export const kalturaIframeEmbedResolver = createUrlEmbedResolver(hosts, kalturaResolveEmbed)

// Kaltura's auto-embed script, which writes the iframe into an empty div at load time. Feeds strip
// the script, and the emptied div dies as an empty tag with the video.
export const kalturaScriptEmbedResolver = createMarkupEmbedResolver(
  hosts.map((host) => `script[src*="${host}/p/" i]`).join(', '),
  (element) => {
    const scriptUrl = parseUrlOnHosts(attr(element, 'src'), hosts)
    const entry = readEntry(scriptUrl)

    if (!entry || !isAnyOf(getQueryParam(entry.parsed.searchParams, 'autoembed'), 'true')) {
      return
    }

    return composeEmbed(entry)
  },
)

export const kalturaFieldCleaners: Array<FieldCleaner> = [
  { provider, field: 'title', drop: 'Kaltura Player' },
]

export const kalturaRenderHint: EmbedRenderHint = {
  provider,
  // The player reads its options from the `flashvars[...]` namespace, not a bare `autoPlay`.
  // Out of a url the key reads `flashvars%5BautoPlay%5D`.
  autoplayParams: { 'flashvars[autoPlay]': 'true' },
}
