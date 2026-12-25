import { find as linkifyFind } from 'linkifyjs'
import { isNonEmptyString } from 'trousse'
import type { DomTransform } from '../../types.js'
import { collectTextNodes, rawTextElements } from '../../utils/dom.js'
import { cleanUrl } from '../../utils/urls.js'
import { createLink } from '../../utils/widgets.js'

const urlProtocolRegex = /^https?:\/\//i
const closerBracketRegex = /\[(?=\/)/g

const linkifyIgnoreTags = ['a', 'pre', 'code', 'kbd', 'samp', 'var', 'noscript']

const shouldSkipElement = (element: Element): boolean => {
  const tag = element.tagName.toLowerCase()

  return linkifyIgnoreTags.includes(tag) || rawTextElements.includes(tag)
}

// A bare url in running text, which the feed never wrapped in an anchor.
export const linkifyUrls: DomTransform = (context) => {
  return (document) => {
    // documentElement is only the first root-level element in a linkedom fragment.
    const textNodes = collectTextNodes(document, shouldSkipElement) as Array<ChildNode>

    for (const node of textNodes) {
      const text = node.textContent

      // Fast pre-check: skip nodes without "://".
      if (!isNonEmptyString(text) || !text.includes('://')) {
        continue
      }

      // A bbcode or shortcode closer glued to a url, as in `{url}[/embed]`, ends it, while any
      // other `[` belongs to the url, as in `?tag[]=`. A space in its place keeps every offset.
      const scannedText = text.replace(closerBracketRegex, ' ')
      const links = linkifyFind(scannedText).filter(
        (link) => link.type === 'url' && urlProtocolRegex.test(link.value),
      )

      if (links.length === 0) {
        continue
      }

      // Split the text node into alternating text + anchor parts.
      // E.g. "Visit https://a.com for info" becomes ["Visit ", <a>, " for info"].
      const parts: Array<Node> = []
      let lastIndex = 0

      for (const link of links) {
        if (link.start > lastIndex) {
          const before = text.slice(lastIndex, link.start)
          parts.push(document.createTextNode(before))
        }

        // cleanAnchorUrls ran before these anchors existed, so this is their only cleaning pass.
        const cleaned = cleanUrl(link.href, context)
        lastIndex = link.end

        if (!cleaned) {
          parts.push(document.createTextNode(link.value))
          continue
        }

        // The text is the URL as written. Show the cleaned one instead when cleaning
        // changed it, so a visible URL never points somewhere else.
        parts.push(createLink(document, cleaned, cleaned === link.href ? link.value : cleaned))
      }

      if (lastIndex < text.length) {
        const after = text.slice(lastIndex)
        parts.push(document.createTextNode(after))
      }

      node.replaceWith(...parts)
    }
  }
}
