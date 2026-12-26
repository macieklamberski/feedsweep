import type { DomTransform } from '../../types.js'
import {
  blockElements,
  collectTextNodes,
  hasText,
  isElement,
  rawTextElements,
} from '../../utils/dom.js'

const imageSelector = 'img, amp-img'
const postSelector = [...blockElements, 'picture'].join(', ')

// The text of a <noscript> stands in for the image, and raw text is never shown.
const hiddenTextElements = ['noscript', 'template', ...rawTextElements]

// Elements that end an open one of their own kind when the output is parsed again.
const itemSelector = 'dd, dt, li, td, th, tr'

const contains = (node: Node, selector: string): boolean => {
  return isElement(node) && (node.matches(selector) || node.querySelector(selector) !== null)
}

const containsText = (node: Node): boolean => {
  return collectTextNodes(node, (element) => hiddenTextElements.includes(element.localName)).some(
    hasText,
  )
}

// Where the post starts among the children of a <picture>, or -1 when none of them is the post.
const findPostStart = (children: Array<ChildNode>): number => {
  let hasImage = false

  return children.findIndex((node) => {
    if (isElement(node) && node.localName === 'noscript') {
      return false
    }

    const isImage = contains(node, imageSelector)

    if (hasImage && isImage) {
      return true
    }

    // The children of an <amp-img> are its fallback, shown when the image fails.
    const isAmpImage = isElement(node) && node.localName === 'amp-img'

    if (!isAmpImage && (contains(node, postSelector) || containsText(node))) {
      return true
    }

    hasImage = hasImage || isImage

    return false
  })
}

// A <picture> can hold no text, so text or a block inside one is the post. The parser puts it there
// when the feed never closes the tag.
export const movePostOutOfPictures: DomTransform = () => {
  return (document) => {
    for (const picture of document.querySelectorAll('picture')) {
      const children: Array<ChildNode> = Array.from(picture.childNodes)
      const start = findPostStart(children)

      if (start === -1) {
        continue
      }

      const post = children.slice(start)
      const hasOwnImage = children.slice(0, start).some((node) => contains(node, imageSelector))

      // An item moved out of the picture lands inside another item, which a second run splits.
      if (!hasOwnImage || post.some((node) => isElement(node) && node.matches(itemSelector))) {
        continue
      }

      // One at a time: a spread of a very long post overflows the call's argument limit.
      for (const node of post.toReversed()) {
        picture.after(node)
      }
    }
  }
}
