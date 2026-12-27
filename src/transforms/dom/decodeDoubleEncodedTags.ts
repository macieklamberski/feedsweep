import type { DomTransform } from '../../types.js'
import {
  hasAncestorWithTagName,
  isText,
  NodeFilter,
  rawTextElements,
  setInnerHtml,
} from '../../utils/dom.js'
import { isEscapedHtmlFragment } from '../../utils/html.js'

// Real elements whose entity-escaped contents are intentional text (a tutorial showing
// `<img>`), and raw-text elements a browser never reads as markup, so their descendants are left
// untouched.
const opaqueTags = new Set(['code', 'pre', 'noscript', ...rawTextElements])

// A paragraph whose `<p>` pair was escaped while the elements inside it were not, so the two tags
// arrive as text on either side of them: `<p>&lt;p&gt;The post <a>…</a>.&lt;/p&gt;</p>`.
const escapedParagraphOpenRegex = /^\s*<p>/
const escapedParagraphCloseRegex = /<\/p>\s*$/

// HTML a feed generator entity-escaped twice, so its tags ship as visible text.
export const decodeDoubleEncodedTags: DomTransform = () => {
  return (document) => {
    document.body.normalize()

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let tempDiv: HTMLDivElement | null = null
    // Collected first: jsdom ends the walk once replaceWith detaches its current node.
    const nodes: Array<Node> = []

    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      nodes.push(node)
    }

    for (const node of nodes) {
      if (!isText(node) || !node.data.includes('<')) {
        continue
      }

      if (hasAncestorWithTagName(node, opaqueTags)) {
        continue
      }

      if (!isEscapedHtmlFragment(node.data)) {
        continue
      }

      if (tempDiv === null) {
        tempDiv = document.createElement('div')
      }

      setInnerHtml(tempDiv, node.data)

      // An escaped <pre> or <code> is a code sample, so the tags inside it are meant as text.
      for (const element of tempDiv.querySelectorAll('code')) {
        // One inside another is text by now.
        if (tempDiv.contains(element)) {
          element.textContent = element.innerHTML
        }
      }

      for (const element of tempDiv.querySelectorAll('pre')) {
        if (tempDiv.contains(element) && !element.querySelector('code')) {
          element.textContent = element.innerHTML
        }
      }

      node.replaceWith(...tempDiv.childNodes)
    }

    for (const paragraph of document.querySelectorAll('p')) {
      const first = paragraph.firstChild
      const last = paragraph.lastChild

      if (!isText(first) || !isText(last) || first === last) {
        continue
      }

      if (hasAncestorWithTagName(paragraph, opaqueTags)) {
        continue
      }

      if (
        !escapedParagraphOpenRegex.test(first.data) ||
        !escapedParagraphCloseRegex.test(last.data)
      ) {
        continue
      }

      first.data = first.data.replace(escapedParagraphOpenRegex, '')
      last.data = last.data.replace(escapedParagraphCloseRegex, '')
    }
  }
}
