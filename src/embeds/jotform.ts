import { getPathSegments, isAnyOf } from 'trousse'
import type { EmbedResolverResult, ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { digitsRegex } from '../utils/urls.js'
import {
  createMarkupEmbedResolver,
  createUrlEmbedResolver,
  matchUrl,
  parseWrittenUrlOnHosts,
} from '../utils/widgets.js'

const provider = 'jotform'

// The page hosts only, since `files.jotform.com` and other subdomains serve uploads. Every
// regional and legacy host serves the same form ids.
const hosts = [
  'form.jotform.co',
  'form.jotform.com',
  'form.jotform.me',
  'form.jotform.us',
  'form.jotformeu.com',
  'form.jotformpro.com',
  'form.jotformz.com',
  'italian.jotform.com',
  'oembed.jotform.com',
  'pci.jotform.com',
  'www.jotform.com',
]

const loaderPathRegex = /^\/jsform\/([^/]+)$/i

const sizes = {
  // The loader's starting box, which the iframe snippet also states. A card form starts at 640,
  // and nothing in the markup tells a card form from a classic one.
  player: { height: 539 },
}

// Any name can be a prefill, which the form reads off its own query, so the query goes to the
// frame as the carrier sends it.
const composeEmbed = (formId: string, carrier: URL): EmbedResolverResult => {
  return {
    provider,
    id: formId,
    src: `https://form.jotform.com/${formId}${carrier.search}`,
    url: `https://form.jotform.com/${formId}`,
    ...sizes.player,
  }
}

// The form frame, which the platform serves at the bare id and at `/form/{id}` alike.
export const jotformResolveEmbed: ResolveUrlEmbed = (url) => {
  const segments = getPathSegments(url)
  const [formRoute] = segments
  const route = isAnyOf(formRoute, 'form') ? segments.slice(1) : segments
  const [formId] = route

  if (route.length !== 1 || !formId || !digitsRegex.test(formId)) {
    return
  }

  return composeEmbed(formId, url)
}

// Jotform's inline form, written in place by a script the pipeline drops, so an item whose whole
// body is the form renders empty. The launcher button on `static/feedback2.js` is not this: it
// opens the form in an overlay, which is chrome and not the item's content.
export const jotformScriptEmbedResolver = createMarkupEmbedResolver(
  'script[src*="jotform" i][src*="/jsform/" i]',
  (element, context) => {
    const src = attr(element, 'src')
    const loader = parseWrittenUrlOnHosts(src, matchUrl(src, context), hosts)
    const formId = loaderPathRegex.exec(loader?.pathname ?? '')?.[1]

    if (!loader || !formId) {
      return
    }

    return composeEmbed(formId, loader)
  },
)

export const jotformIframeEmbedResolver = createUrlEmbedResolver(hosts, jotformResolveEmbed)
