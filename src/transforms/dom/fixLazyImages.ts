import { coerceNumber } from 'trousse'
import type { DomTransform, TransformContext } from '../../types.js'
import { getElementDimensions, getLazyValue, pixelDimensionLimit } from '../../utils/dom.js'
import { getImageFingerprint, parseSrcset } from '../../utils/images.js'
import * as styles from '../../utils/styles.js'
import { isUrlShaped, isUsableSrc } from '../../utils/urls.js'

// Lazy image attributes also carry JSON blobs, which isUrlShaped alone lets through.
const isUsableLazyValue = (value: string): boolean => {
  return isUrlShaped(value) && !value.startsWith('{') && !value.startsWith('[')
}

const isPixelLength = (value: number | undefined): boolean => {
  return value !== undefined && value <= pixelDimensionLimit
}

// Only the pixel-sized declarations go, so every other rule stays as the source wrote it.
const dropPixelStyleDimensions = (element: Element): void => {
  const pixelProperties = ['width', 'height'].filter((property) => {
    const pixels = styles.pixels(element, property)

    return isPixelLength(coerceNumber(pixels))
  })

  if (pixelProperties.length === 0) {
    return
  }

  styles.removeDeclarations(element, pixelProperties)
}

// A lazy loader sizes its placeholder gif at a pixel, in attributes or inline style, which then
// reads as a tracking pixel once the real src is in place.
const dropPixelDimensions = (element: Element): void => {
  const { width, height } = getElementDimensions(element)

  if (isPixelLength(width)) {
    element.removeAttribute('width')
  }

  if (isPixelLength(height)) {
    element.removeAttribute('height')
  }

  dropPixelStyleDimensions(element)
}

// A data: or blank src is a lazy placeholder and names no picture.
const getImageUrls = (
  element: Element,
  srcAttributes: Array<string>,
  srcsetAttributes: Array<string>,
): Array<string> => {
  const urls: Array<string> = []

  for (const attribute of srcAttributes) {
    urls.push(element.getAttribute(attribute) ?? '')
  }

  for (const attribute of srcsetAttributes) {
    const srcset = element.getAttribute(attribute)

    for (const candidate of srcset ? parseSrcset(srcset) : []) {
      urls.push(candidate.url)
    }
  }

  return urls.filter((url) => {
    return isUsableSrc(url) && isUsableLazyValue(url) && !url.startsWith('data:')
  })
}

const getImageFingerprints = (urls: Array<string>, context: TransformContext): Set<string> => {
  const fingerprints = new Set<string>()

  for (const url of urls) {
    const fingerprint = getImageFingerprint(url, context)

    if (fingerprint) {
      fingerprints.add(fingerprint)
    }
  }

  return fingerprints
}

// An <img> whose real src or srcset sits in a lazy attribute, or in a <noscript> twin beside it.
export const fixLazyImages: DomTransform = (context) => {
  const lazySrcSet = new Set(context.lazySrcAttributes)
  const lazySrcsetSet = new Set(context.lazySrcsetAttributes)
  const { lazySrcAttributes, lazySrcsetAttributes } = context
  const srcAttributes = ['src', ...lazySrcAttributes]
  const srcsetAttributes = ['srcset', ...lazySrcsetAttributes]

  return (document) => {
    // <source> included: flattenPictureElements reads its srcset next and would drop the AVIF one.
    const elements = document.querySelectorAll('img, source')

    for (const element of elements) {
      let hasSrcCandidate = false
      let hasSrcsetCandidate = false

      for (const name of element.getAttributeNames()) {
        if (!hasSrcCandidate && lazySrcSet.has(name)) {
          hasSrcCandidate = true
        }

        if (!hasSrcsetCandidate && lazySrcsetSet.has(name)) {
          hasSrcsetCandidate = true
        }

        if (hasSrcCandidate && hasSrcsetCandidate) {
          break
        }
      }

      // Promote the real src/srcset but keep the original lazy attributes in place.
      if (hasSrcCandidate) {
        const src = getLazyValue(element, lazySrcAttributes, isUsableLazyValue)

        if (src) {
          element.setAttribute('src', src)
          dropPixelDimensions(element)
        }
      }

      if (hasSrcsetCandidate) {
        const srcset = getLazyValue(element, lazySrcsetAttributes, isUsableLazyValue)

        if (srcset) {
          element.setAttribute('srcset', srcset)
        }
      }
    }

    // Extract the image from a noscript wrapper when an <img> of the same picture sits directly
    // before it. A noscript tracking pixel after a content image would otherwise replace it.
    const noscripts = document.querySelectorAll('noscript')

    for (const noscript of noscripts) {
      const sibling = noscript.previousElementSibling
      const image = noscript.querySelector('img')

      if (sibling?.localName !== 'img' || !image) {
        continue
      }

      const siblingUrls = getImageUrls(sibling, srcAttributes, srcsetAttributes)
      const imageUrls = getImageUrls(image, srcAttributes, srcsetAttributes)
      const siblingFingerprints = getImageFingerprints(siblingUrls, context)
      const imageFingerprints = getImageFingerprints(imageUrls, context)
      const isPlaceholder = siblingUrls.length === 0
      const isSamePicture = [...imageFingerprints].some((fingerprint) => {
        return siblingFingerprints.has(fingerprint)
      })

      if (!isPlaceholder && !isSamePicture) {
        continue
      }

      sibling.remove()
      noscript.outerHTML = noscript.innerHTML
    }
  }
}
