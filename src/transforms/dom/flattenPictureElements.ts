import { isPresent, toMap } from 'trousse'
import type { DomTransform } from '../../types.js'
import { find, getLazyValue, isEmptyElement } from '../../utils/dom.js'
import { widestSrcsetUrl } from '../../utils/images.js'
import { isUsableSrc } from '../../utils/urls.js'
import { createImage } from '../../utils/widgets.js'

// Prefer AVIF, then WebP. Other source types are not worth promoting over the
// <img> fallback, which is already a widely-supported format.
const formatRank = toMap({
  'image/avif': 2,
  'image/webp': 1,
})

// A <picture> the feed never closes holds the rest of the post, with its pictures and videos.
const isOwnedBy = (element: Element, picture: Element): boolean => {
  return element.closest('picture, video, audio') === picture
}

const findOwnSources = (picture: Element): Array<Element> => {
  return [...picture.querySelectorAll('source')].filter((source) => isOwnedBy(source, picture))
}

// Best format-only <source>: has a srcset, has no media attribute (so
// art-direction crops are skipped), preferring AVIF over WebP.
const pickModernSource = (sources: Array<Element>): Element | undefined => {
  let best: Element | undefined
  let bestRank = 0

  for (const source of sources) {
    const srcset = source.getAttribute('srcset')

    if (source.hasAttribute('media') || !srcset || !widestSrcsetUrl(srcset)) {
      continue
    }

    const type = source.getAttribute('type')?.toLowerCase() ?? ''
    const rank = formatRank.get(type) ?? 0

    if (rank > bestRank) {
      best = source
      bestRank = rank
    }
  }

  return best
}

const firstSourceWithSrcset = (sources: Array<Element>): Element | undefined => {
  for (const source of sources) {
    const srcset = source.getAttribute('srcset')

    if (srcset && widestSrcsetUrl(srcset)) {
      return source
    }
  }
}

// Replaces a <picture> with its image, followed by whatever else the <picture> holds.
const replacePicture = (picture: Element, sources: Array<Element>, image?: Element): void => {
  if (image) {
    picture.before(image)
  }

  for (const source of sources) {
    source.remove()
  }

  if (isEmptyElement(picture)) {
    picture.remove()
    return
  }

  picture.replaceWith(...picture.childNodes)
}

// A <picture> whose AVIF or WebP lives only in a <source>, sometimes with no <img> fallback.
export const flattenPictureElements: DomTransform = (context) => {
  return (document) => {
    const pictures = document.querySelectorAll('picture')

    for (const picture of pictures) {
      const existing = find(picture, 'img', (image) => isOwnedBy(image, picture))
      const sources = findOwnSources(picture)
      const modern = pickModernSource(sources)

      if (existing) {
        const srcset = modern?.getAttribute('srcset')
        const url = widestSrcsetUrl(srcset)

        if (srcset && url) {
          existing.setAttribute('src', url)
          existing.setAttribute('srcset', srcset)
        }

        // Give a src-less img a fallback from its own srcset, for renderers
        // that need a plain src.
        if (!isUsableSrc(existing.getAttribute('src'))) {
          const ownUrl = widestSrcsetUrl(existing.getAttribute('srcset'))

          if (ownUrl) {
            existing.setAttribute('src', ownUrl)
          }
        }

        // Left in place, sizes="auto" renders the lifted img at 0x0 under width:auto.
        if (existing.getAttribute('sizes') === 'auto') {
          existing.removeAttribute('sizes')
        }

        replacePicture(picture, sources, existing)
        continue
      }

      const source = modern ?? firstSourceWithSrcset(sources)
      const srcset = source?.getAttribute('srcset')
      const url = widestSrcsetUrl(srcset)

      // No img and no usable source: a picture that renders nothing.
      if (!srcset || !url) {
        replacePicture(picture, sources)
        continue
      }

      const alt = getLazyValue(picture, context.lazyAltAttributes, isPresent)

      replacePicture(picture, sources, createImage(document, { src: url, srcset, alt }))
    }
  }
}
