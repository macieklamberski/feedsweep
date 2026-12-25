import type { DomTransform } from '../../types.js'
import { attr, text } from '../../utils/dom.js'
import {
  createIframe,
  isEmbedOrMediaResolver,
  isResolvedIframe,
  matchUrl,
} from '../../utils/widgets.js'

const wrapperSelector = '.wp-block-embed__wrapper'
const contentSelector = 'img, video, audio, iframe, object, embed[src]'

const whitespaceRegex = /\s/

// A WordPress embed block whose oEmbed call never rendered: the wrapper holds only the source url,
// as text or as an anchor autolinked onto it.
export const rebuildWordpressEmbeds: DomTransform = (context) => {
  const resolvers = context.widgetResolvers.filter(isEmbedOrMediaResolver)

  return async (document) => {
    for (const wrapper of document.querySelectorAll(wrapperSelector)) {
      const url = text(wrapper) ?? ''

      // Prose beside the url is the publisher's, not the block's.
      if (whitespaceRegex.test(url)) {
        continue
      }

      const anchor = wrapper.querySelector('a')

      if (anchor && matchUrl(attr(anchor, 'href'), context) !== matchUrl(url, context)) {
        continue
      }

      // A blockquote around the url is another platform's carrier, such as Instagram's captioned
      // post, and its own resolver mints more than the url alone does.
      if (wrapper.querySelector('blockquote')) {
        continue
      }

      // An image or a native player is content the frame would replace. A styling element around
      // the url holds nothing but the url.
      if (wrapper.querySelector(contentSelector)) {
        continue
      }

      // The probe is a bare iframe onto the url, so a resolver answers for it alone. An unclaimed
      // url stays as the text or link it is.
      const probe = createIframe(document, url)

      if (!(await isResolvedIframe(probe, resolvers, context))) {
        continue
      }

      wrapper.textContent = ''
      wrapper.appendChild(probe)
    }
  }
}
