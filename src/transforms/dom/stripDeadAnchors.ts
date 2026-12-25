import { isDeadHref } from 'trousse'
import type { DomTransform } from '../../types.js'
import { text } from '../../utils/dom.js'
import { cleanUrl, getUrlHooks } from '../../utils/urls.js'

const wholeUrlRegex = /^https?:\/\/[^\s…]+$/i

// The address an anchor shows as its whole text. A shortened one, `https://example.com/a...b`,
// leads nowhere.
const getShownUrl = (anchor: Element): string | undefined => {
  // Linkedom nests unclosed anchors, and reading the text of each level is quadratic.
  if (anchor.querySelector('a')) {
    return
  }

  const shown = text(anchor)

  if (!shown || shown.includes('...') || !wholeUrlRegex.test(shown)) {
    return
  }

  return shown
}

// An anchor whose href goes nowhere, which still looks clickable.
export const stripDeadAnchors: DomTransform = (context) => {
  const { repairUrl } = getUrlHooks(context)

  return (document) => {
    const anchors = document.querySelectorAll('a')

    for (const anchor of anchors) {
      const href = anchor.getAttribute('href')

      // An anchor with no href is a named target other links scroll to.
      // The repair empties a href of only a non-breaking space, which is a relative path.
      if (href === null || !isDeadHref(repairUrl(href) || href)) {
        continue
      }

      const shownUrl = getShownUrl(anchor)
      const cleaned = shownUrl && cleanUrl(shownUrl, context)

      if (cleaned) {
        anchor.setAttribute('href', cleaned)
        continue
      }

      // Unwrapping an anchor with an id or name breaks the #fragment and aria-* links to it.
      if (anchor.hasAttribute('id') || anchor.hasAttribute('name')) {
        continue
      }

      const parent = anchor.parentNode

      if (!parent) {
        continue
      }

      while (anchor.firstChild) {
        parent.insertBefore(anchor.firstChild, anchor)
      }

      anchor.remove()
    }
  }
}
