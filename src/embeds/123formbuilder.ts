import { getQueryParam, isAnyOf } from 'trousse'
import type { EmbedRenderHint, EmbedResolverResult, ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { iframeResizerHeightRequest, readIframeResizerHeight } from '../utils/hints.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = '123formbuilder'

// 123ContactForm is the platform's former name, and its host still serves the same form ids.
const hosts = ['123formbuilder.com', '123contactform.com']

const loaderPathRegex = /^\/embed\/([^/]+)\.js$/i
const formPathRegex = /^\/(\d+)\/?$/
const legacyFramePathRegex = /^\/my-contact-form-(?:a\d+-)?(\d+)\.html$/i

const composeEmbed = (formId: string): EmbedResolverResult => {
  return {
    provider,
    id: formId,
    src: `https://form.123formbuilder.com/${formId}`,
    url: `https://form.123formbuilder.com/${formId}`,
  }
}

// The form page, `form.123formbuilder.com/{id}`, and the older iframe snippet's
// `my-contact-form-{id}.html`, which redirects onto the same host.
export const oneTwoThreeFormBuilderResolveEmbed: ResolveUrlEmbed = (url) => {
  const pathname = url.pathname
  const formId = formPathRegex.exec(pathname)?.[1] ?? legacyFramePathRegex.exec(pathname)?.[1]

  if (!formId) {
    return
  }

  return composeEmbed(formId)
}

// The inline form, written in place by `/embed/{id}.js`, a script the pipeline drops. The frame
// the loader writes carries the host page's address in `ref`, so the form page is minted instead.
export const oneTwoThreeFormBuilderScriptEmbedResolver = createMarkupEmbedResolver(
  hosts.map((host) => `script[src*="${host}/embed/" i]`).join(', '),
  (element, context) => {
    const loader = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), hosts)
    const formId = loaderPathRegex.exec(loader?.pathname ?? '')?.[1]

    if (!loader || !formId) {
      return
    }

    // The loader writes nothing without `data-role="form"`, and `?type=lightbox` opens the form
    // in an overlay from a text link, which is chrome.
    if (
      !isAnyOf(attr(element, 'data-role'), 'form') ||
      isAnyOf(getQueryParam(loader, 'type'), 'lightbox')
    ) {
      return
    }

    return composeEmbed(formId)
  },
)

export const oneTwoThreeFormBuilderIframeEmbedResolver = createUrlEmbedResolver(
  hosts,
  oneTwoThreeFormBuilderResolveEmbed,
)

// The form's height follows its fields, and it reports one only to a parent that starts
// iframe-resizer.
export const oneTwoThreeFormBuilderRenderHint: EmbedRenderHint = {
  provider,
  origin: 'https://form.123formbuilder.com',
  requestHeight: iframeResizerHeightRequest,
  readHeight: readIframeResizerHeight,
}
