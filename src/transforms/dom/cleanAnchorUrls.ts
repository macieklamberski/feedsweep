import { stripUrlIgnorableChars } from 'trousse'
import type { DomTransform } from '../../types.js'
import { getUrlHooks } from '../../utils/urls.js'

// The links a click or a citation leads to. A form that loses its action submits to the page it is
// read on, so form targets stay as published.
const linkAttributes = [
  { selector: 'a[href], area[href]', attribute: 'href' },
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

        // stripDeadAnchors unwraps a link with a blank href, and keeps one with no href.
        if (!url || !stripUrlIgnorableChars(url)) {
          continue
        }

        const cleaned = hooks.cleanUrl(url, context.baseUrl)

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
