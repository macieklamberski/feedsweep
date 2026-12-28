import { parseHTML } from 'linkedom'
import { isAnyOf } from 'trousse'
import { walkElements } from '../utils/dom.js'

// https://github.com/WebReflection/linkedom/issues/235: attribute names stay cased, won't fix.
// Names are lowercased once here, so every transform reads them by lowercase name. The first of
// two names that fold to the same one wins, per the HTML spec.
const normalizeAttributeCase = (document: Document): void => {
  walkElements(document, (element) => {
    if (!element.hasAttributes()) {
      return
    }

    let needsRewrite = false

    for (const name of element.getAttributeNames()) {
      if (name.toLowerCase() !== name) {
        needsRewrite = true
        break
      }
    }

    if (!needsRewrite) {
      return
    }

    const original = Array.from(element.attributes).map((attribute) => ({
      name: attribute.name,
      value: attribute.value,
    }))
    const final = new Map<string, string>()

    for (const { name, value } of original) {
      const lower = name.toLowerCase()

      if (final.has(lower)) {
        continue
      }

      final.set(lower, value)
    }

    for (const { name } of original) {
      element.removeAttribute(name)
    }

    for (const [name, value] of final) {
      element.setAttribute(name, value)
    }
  })
}

// https://github.com/WebReflection/linkedom/issues/326: a self-closed tag in <svg> eats siblings.
// The parse stays in HTML mode inside <svg>, where `<title />` is an open tag and the `<path>`
// after it lands inside the title.
const svgOpenRegex = /<svg\b/gi
const svgCloseRegex = /<\/svg>/gi
const tagStartRegex = /<(?<name>[a-z][a-z0-9-]*)/gi
const leadingWhitespaceRegex = /^\s/

// Void HTML elements per the HTML spec. Inside <foreignObject> a `</br>` parses as a second <br>.
const voidElements = [
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]

// A tag runs from its `<` to the first `>` after it, so markup is cut at each `>` and every piece
// is read once.
const expandSelfClosedTag = (piece: string): string => {
  if (!piece.endsWith('/>')) {
    return piece
  }

  for (const match of piece.matchAll(tagStartRegex)) {
    const name = match.groups?.name ?? ''
    const attributes = piece.slice(match.index + match[0].length, -2)

    if (attributes && !leadingWhitespaceRegex.test(attributes)) {
      continue
    }

    if (isAnyOf(name, voidElements)) {
      return piece
    }

    return `${piece.slice(0, match.index)}<${name}${attributes}></${name}>`
  }

  return piece
}

const expandSelfClosedTags = (markup: string): string => {
  let expanded = ''
  let start = 0

  for (let end = markup.indexOf('>'); end !== -1; end = markup.indexOf('>', start)) {
    expanded += expandSelfClosedTag(markup.slice(start, end + 1))
    start = end + 1
  }

  return `${expanded}${markup.slice(start)}`
}

const expandSvgSelfClose = (html: string): string => {
  let result = ''
  let position = 0

  svgOpenRegex.lastIndex = 0

  while (true) {
    const open = svgOpenRegex.exec(html)

    if (!open) {
      break
    }

    const openEnd = html.indexOf('>', svgOpenRegex.lastIndex)

    // No later <svg> has a `>` or a `</svg>` either. A lazy regex would rescan to the end from
    // each one.
    if (openEnd === -1) {
      break
    }

    svgCloseRegex.lastIndex = openEnd + 1

    const close = svgCloseRegex.exec(html)

    if (!close) {
      break
    }

    const svgBlock = html.slice(open.index, svgCloseRegex.lastIndex)

    const expanded = expandSelfClosedTags(svgBlock)

    result += `${html.slice(position, open.index)}${expanded}`
    position = svgCloseRegex.lastIndex
    svgOpenRegex.lastIndex = position
  }

  return `${result}${html.slice(position)}`
}

// The HTML-mode parse also lowercases `<linearGradient>` and `<clipPath>`, which a browser does
// not render as a gradient or a clip. jsdom keeps the case.
export const parseHtml = (html: string): Document => {
  const { document } = parseHTML(
    `<!doctype html><html><head></head><body>${expandSvgSelfClose(html)}</body></html>`,
  )

  normalizeAttributeCase(document)

  return document
}
