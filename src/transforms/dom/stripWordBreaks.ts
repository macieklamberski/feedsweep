import type { DomTransform } from '../../types.js'

// Keeps the answer for every ancestor it climbs, so elements that share ancestors climb them once.
const hasAncestorIn = (
  element: Element,
  elements: Set<Element>,
  answers: Map<Element, boolean>,
): boolean => {
  const climbed: Array<Element> = []
  let ancestor = element.parentElement

  while (ancestor && !elements.has(ancestor) && !answers.has(ancestor)) {
    climbed.push(ancestor)
    ancestor = ancestor.parentElement
  }

  const answer = ancestor ? (answers.get(ancestor) ?? true) : false

  for (const passed of climbed) {
    answers.set(passed, answer)
  }

  return answer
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

    const answers = new Map<Element, boolean>()

    for (const parent of parents) {
      // Normalizing an element merges the text of everything inside it.
      if (!hasAncestorIn(parent, parents, answers)) {
        parent.normalize()
      }
    }
  }
}
