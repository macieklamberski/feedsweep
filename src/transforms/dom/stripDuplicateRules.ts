import type { DomTransform } from '../../types.js'
import { isComment, isElement, isWhitespaceText } from '../../utils/dom.js'

const isRule = (node: Node | null): boolean => {
  return isElement(node) && node.localName === 'hr'
}

// A run of <hr> elements separates nothing the first one has not already separated.
// An editor emits a separator twice over, or a stripped block leaves the rules around it touching.
export const stripDuplicateRules: DomTransform = () => {
  return (document) => {
    for (const rule of document.querySelectorAll('hr')) {
      // An earlier rule of the same run removed this one.
      if (!rule.parentNode) {
        continue
      }

      let next = rule.nextSibling

      while (next && (isWhitespaceText(next) || isComment(next) || isRule(next))) {
        const following: ChildNode | null = next.nextSibling

        if (isRule(next)) {
          next.remove()
        }

        next = following
      }
    }
  }
}
