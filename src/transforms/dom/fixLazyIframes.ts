import { isAnyOf } from 'trousse'
import type { DomTransform } from '../../types.js'
import { getLazyValue } from '../../utils/dom.js'
import { getUrlHooks, isUsableSrc } from '../../utils/urls.js'

// Srcs a platform points a deferred iframe at while the real URL sits in a lazy attribute: a
// src matching one of these is a placeholder, not content.
// Invision Community pairs its page with data-embed-src, Complianz its video with data-src-cmplz,
// OSYouTube its page with data-src.
const placeholderSrcRegexes = [
  // Invision Community's blank page or spacer image.
  /\/applications\/core\/interface\/(?:index\.html|js\/spacer\.png)(?:[?#]|$)/i,
  /\/complianz-gdpr(?:-premium)?\/assets\/video\//i, // Complianz's placeholder video
  // Joomla OSYouTube's "Load after page load" page, which shows only "Loading...".
  /(?:^|\/)plugins\/content\/osyoutube\/index\.html$/i,
  /^data:image\//i, // bLazy's transparent gif
  // consentmanager's `blank` and WP Rocket's `about:blank`, once resolved against the page.
  /(?:^|\/)(?:about:)?blank$/i,
]

// An iframe whose src is blank or a placeholder page, the real url parked in a lazy attribute.
export const fixLazyIframes: DomTransform = (context) => {
  const { lazyIframeAttributes, baseUrl } = context
  const { repairAndResolveUrl } = getUrlHooks(context)

  return (document) => {
    for (const iframe of document.querySelectorAll('iframe')) {
      const src = iframe.getAttribute('src')

      if (isUsableSrc(src) && !isAnyOf(src, placeholderSrcRegexes)) {
        continue
      }

      const value = getLazyValue(iframe, lazyIframeAttributes)

      if (value) {
        iframe.setAttribute('src', repairAndResolveUrl(value, baseUrl) ?? value)
      }
    }
  }
}
