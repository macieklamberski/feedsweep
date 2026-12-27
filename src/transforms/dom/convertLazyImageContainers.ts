import type { DomTransform } from '../../types.js'
import { batchSelectors, hasText } from '../../utils/dom.js'
import { imageFileRegex } from '../../utils/urls.js'
import { createImage } from '../../utils/widgets.js'

// A <div> or <figure> that parks the image url in a lazy attribute and builds the <img> with JS.
// A gallery widget renders one as <div class="…_gallery_img" data-src="…">.
export const convertLazyImageContainers: DomTransform = (context) => {
  const { lazySrcAttributes } = context
  const nonContentSelectors = batchSelectors(context.nonContentSelectors)

  return (document) => {
    let nonContentElements: Set<Element> | undefined

    for (const element of document.querySelectorAll('div, figure')) {
      // Without the extension check an AJAX loader url on the same attribute becomes an <img>.
      const src = lazySrcAttributes
        .map((attribute) => element.getAttribute(attribute))
        .find((value) => !!value && imageFileRegex.test(value))

      if (!src) {
        continue
      }

      // A container that already wraps media is a layout wrapper. The lazy attribute
      // belongs to the inner element, not to a missing image.
      if (element.querySelector('img, picture, video, iframe, source')) {
        continue
      }

      // Queried once per document: matching every container against the whole list is slow.
      if (!nonContentElements) {
        nonContentElements = new Set(
          nonContentSelectors.flatMap((selector) => [...document.querySelectorAll(selector)]),
        )
      }

      // stripNonContentElements removes the container later. As an <img>, a share bar that names its
      // picture in data-image matches none of its selectors.
      if (nonContentElements.has(element)) {
        continue
      }

      const image = createImage(document, { src })

      // A container with content, like a figure with its figcaption, keeps it beside the image.
      if (element.children.length > 0 || hasText(element)) {
        element.prepend(image)
        continue
      }

      element.replaceWith(image)
    }
  }
}
