import type { EmbedResolverResult, ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'lglforms'

const hosts = ['secure.lglforms.com']

const formPathRegex = /^\/form_engine\/s\/([^/]+)$/i
const loaderPathRegex = /^\/form_engine\/s\/([^/]+)\.js$/i

const sizes = {
  // A form's height follows its fields, and the frame posts one only to the page its `origin`
  // query names, which is the reader's own address, so a long form scrolls inside the frame.
  player: { height: 600 },
}

const composeEmbed = (formKey: string): EmbedResolverResult => {
  return {
    provider,
    id: formKey,
    src: `https://secure.lglforms.com/form_engine/s/${formKey}`,
    url: `https://secure.lglforms.com/form_engine/s/${formKey}`,
    ...sizes.player,
  }
}

// The form page, `secure.lglforms.com/form_engine/s/{key}`.
export const lglformsResolveEmbed: ResolveUrlEmbed = (url) => {
  const formKey = formPathRegex.exec(url.pathname)?.[1]

  if (!formKey) {
    return
  }

  return composeEmbed(formKey)
}

// LGL Forms' embed, a script that writes the form's frame in place and that the pipeline drops.
// The frame it writes carries the host page's address in `origin`, so the form page is minted.
export const lglformsScriptEmbedResolver = createMarkupEmbedResolver(
  'script[src*="lglforms.com/form_engine/s/" i]',
  (element, context) => {
    const loader = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), hosts)
    const formKey = loaderPathRegex.exec(loader?.pathname ?? '')?.[1]

    if (!formKey) {
      return
    }

    return composeEmbed(formKey)
  },
)

export const lglformsIframeEmbedResolver = createUrlEmbedResolver(hosts, lglformsResolveEmbed)
