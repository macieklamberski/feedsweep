import type { DomTransform } from '../../types.js'
import { isBlockElement, isElement, isText } from '../../utils/dom.js'

const targetSelector = [
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'blockquote',
  'dd',
].join(', ')

const leadingWhitespaceRegex = /^\s+/

// HTML's collapsible whitespace set; any other `\s` char (U+00A0, U+2000–200A,
// U+202F, U+205F, U+3000, …) is fixed-width and renders as indentation.
const nonCollapsingWhitespaceRegex = /[^ \t\n\f\r]/

// Block text prefixed with &nbsp; runs to fake an indent, which renders as a hard left margin.
// Ordinary leading whitespace collapses at the start of a block and renders no indent.
export const stripLeadingIndentation: DomTransform = () => {
  return (document) => {
    // A comment or a tracking pixel removed from inside the run leaves it in two text nodes.
    document.body.normalize()

    for (const block of document.querySelectorAll(targetSelector)) {
      // Descend the leftmost path to the first text node, stepping through inline
      // wrappers but stopping at nested blocks, which their own match handles.
      let node = block.firstChild

      while (isElement(node) && !isBlockElement(node) && node.firstChild) {
        node = node.firstChild
      }

      if (!isText(node)) {
        continue
      }

      const leading = leadingWhitespaceRegex.exec(node.data)?.[0] ?? ''

      if (!nonCollapsingWhitespaceRegex.test(leading)) {
        continue
      }

      // An empty text node left behind keeps the inline wrapper around it from counting as empty.
      if (leading.length === node.data.length) {
        node.remove()
        continue
      }

      node.data = node.data.slice(leading.length)
    }
  }
}
