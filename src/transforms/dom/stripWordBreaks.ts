import type { DomTransform } from '../../types.js'

const hasAncestorIn = (element: Element, elements: Set<Element>): boolean => {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (elements.has(parent)) {
      return true
    }
  }

  return false
}

// A <wbr> inside a bare url, which splits the text node so linkification sees only a dead stub.
// Email clients emit `youtu.be/<wbr>{id}` for long links.
export const stripWordBreaks: DomTransform = () => {
  return (document) => {
    const parents = new Set<Element>()

    for (const wbr of Array.from(document.getElementsByTagName('wbr'))) {
      if (wbr.parentElement) {
        parents.add(wbr.parentElement)
      }

      wbr.remove()
    }

    for (const parent of parents) {
      // Normalizing an element merges the text of everything inside it.
      if (!hasAncestorIn(parent, parents)) {
        parent.normalize()
      }
    }
  }
}
