import { encodePathSegment, isAnyOf } from 'trousse'
import { composeEmbedUrl } from '../../embeds/piktochart.js'
import type { DomTransform, TransformContext } from '../../types.js'
import { attr, isElement, isWhitespaceText, text } from '../../utils/dom.js'
import { parseUrlOnHosts } from '../../utils/urls.js'
import { createIframe, matchUrl } from '../../utils/widgets.js'

const loadingTextRegex = /^Loading(?:\.\.\.|…)$/

const loaderWrappers = ['.embed-loading-overlay', '.pikto-canvas-wrap', '.pikto-canvas']

const isLoadingGif = (element: Element, context: TransformContext): boolean => {
  const parsed = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), 'piktochart.com')

  return isAnyOf(parsed?.pathname, '/loading.gif')
}

const isLoadingText = (element: Element): boolean => {
  return element.children.length === 0 && loadingTextRegex.test(text(element) ?? '')
}

const removeLoaderChrome = (element: Element, context: TransformContext): void => {
  for (const image of element.querySelectorAll('img')) {
    if (!isLoadingGif(image, context)) {
      continue
    }

    let next = image.nextSibling

    while (next && isWhitespaceText(next)) {
      next = next.nextSibling
    }

    if (isElement(next) && next.localName === 'br') {
      next.remove()
    }

    image.remove()
  }

  for (const child of element.querySelectorAll('div, p')) {
    if (isLoadingText(child)) {
      child.remove()
    }
  }

  for (const wrapper of element.querySelectorAll(loaderWrappers.join(', '))) {
    wrapper.replaceWith(...wrapper.childNodes)
  }
}

// Piktochart's script snippet: a div naming the uid, which only the loader script fills with the
// infographic. Bloggers' editors put prose inside its loading overlay, so that prose stays.
export const rebuildPiktochartEmbeds: DomTransform = (context) => (document) => {
  for (const element of document.querySelectorAll('div.piktowrapper-embed')) {
    // The uid comes out of its attribute decoded, and it goes into a path.
    const uid = encodePathSegment(attr(element, 'data-uid') ?? attr(element, 'pikto-uid') ?? '')

    if (!uid) {
      continue
    }

    removeLoaderChrome(element, context)

    element.before(...element.childNodes)
    const embedUrl = composeEmbedUrl(uid)
    element.replaceWith(createIframe(document, embedUrl))
  }
}
