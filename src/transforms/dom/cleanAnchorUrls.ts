import type { DomTransform } from '../../types.js'
import { getUrlHooks } from '../../utils/urls.js'

// The links a click, a submit or a citation leads to.
const linkAttributes = [
  { selector: 'a[href], area[href]', attribute: 'href' },
  { selector: 'form[action]', attribute: 'action' },
  { selector: '[formaction]', attribute: 'formaction' },
  { selector: 'blockquote[cite], q[cite], ins[cite], del[cite]', attribute: 'cite' },
]

// Links as the publisher pasted them, redirect wrappers and tracking params included.
export const cleanAnchorUrls: DomTransform = (context) => {
  return (document) => {
    if (!context.cleanUrlFn) {
      return
    }

    const hooks = getUrlHooks(context)

    for (const { selector, attribute } of linkAttributes) {
      for (const element of document.querySelectorAll(selector)) {
        const url = element.getAttribute(attribute)

        if (!url) {
          continue
        }

        // A `#note` link names a place on the page, and resolving it would turn it into a page link.
        const cleaned = url.startsWith('#')
          ? context.cleanUrlFn(url)
          : hooks.cleanUrl(url, context.baseUrl)

        if (!cleaned) {
          element.removeAttribute(attribute)
          continue
        }

        if (cleaned !== url) {
          element.setAttribute(attribute, cleaned)
        }
      }
    }
  }
}
