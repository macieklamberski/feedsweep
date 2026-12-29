import { find as linkifyFind } from 'linkifyjs'
import { isNonEmptyString, pageExtensions } from 'trousse'
import type { DomTransform } from '../../types.js'
import { collectTextNodes, rawTextElements } from '../../utils/dom.js'
import { cleanUrl } from '../../utils/urls.js'
import { createLink } from '../../utils/widgets.js'

type FoundUrl = {
  value: string
  href: string
  start: number
  end: number
}

const urlProtocolRegex = /^https?:\/\//i
const asciiRunRegex = /[!-~]+/g
const cjkEndRegex = /[。；）〉》」』】]/
const cjkSeparatorRegex = /[、，：]/
const cjkTextRegex = /[、，：（〈《「『【\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u
// A host with no path, or a page file such as `index.html`. `www.` and one label is no whole host,
// as in `www.web制作.com`.
const completeUrlRegex = new RegExp(
  `://(?!www\\.[^./?#]*$)[^/?#]*\\.[a-z]{2,}$|\\.(?:${pageExtensions.join('|')})$`,
  'i',
)

const linkifyIgnoreTags = ['a', 'pre', 'code', 'kbd', 'samp', 'var', 'noscript']

const shouldSkipElement = (element: Element): boolean => {
  const tag = element.tagName.toLowerCase()

  return linkifyIgnoreTags.includes(tag) || rawTextElements.includes(tag)
}

// Japanese and Chinese put no space after a url, and linkify reads their text as part of it. A path
// can hold most of these characters, as `/wiki/日本` and `/wiki/1987、ある闘いの真実`, so they end only
// a url that is complete before them.
const splitAfterUrls = (text: string): Array<string> => {
  const parts: Array<string> = []
  let start = 0

  for (const match of text.matchAll(asciiRunRegex)) {
    const end = match.index + match[0].length
    const next = text.charAt(end)

    if (!next || !match[0].includes('://')) {
      continue
    }

    const isEnd =
      cjkEndRegex.test(next) ||
      (cjkSeparatorRegex.test(next) && match[0].endsWith('/')) ||
      (cjkTextRegex.test(next) && completeUrlRegex.test(match[0]))

    if (isEnd) {
      parts.push(text.slice(start, end))
      start = end
    }
  }

  parts.push(text.slice(start))

  return parts
}

const findUrls = (text: string): Array<FoundUrl> => {
  const urls: Array<FoundUrl> = []
  let offset = 0

  for (const part of splitAfterUrls(text)) {
    for (const { type, value, href, start, end } of linkifyFind(part)) {
      if (type === 'url' && urlProtocolRegex.test(value)) {
        urls.push({ value, href, start: offset + start, end: offset + end })
      }
    }

    offset += part.length
  }

  return urls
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

      const links = findUrls(text)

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
