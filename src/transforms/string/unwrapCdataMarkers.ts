import type { StringTransform } from '../../types.js'

const cdataStart = '<![CDATA['
const cdataEnd = ']]>'

// The markup before a marker that opens the post. WordPress writes an excerpt's inside a `<p>`.
const leadingRegex = /^(?:\s|<(?:p|div|br)\b[^<>]*>)*$/i
// A marker inside a script or a style is its own text. One behind `/*` or `//` belongs to a script
// whose tag is gone, and leaving it keeps that script out of the post.
const quotedMarkerRegex =
  /<(script|style)\b(?:(?!<\/\1)[\s\S])*|<!\[CDATA\[(?<!\/[*/]\s*<!\[CDATA\[)/gi

// Escapes every marker that sits in the text, so the parser reads no comment there.
const escapeMarkers = (html: string): string => {
  return html.replace(quotedMarkerRegex, (match) => {
    return match.startsWith('<!') ? `&lt;${match.slice(1)}` : match
  })
}

// Entity-escaped CDATA markers decode to a literal <![CDATA[ … ]]> that reads as a comment, which
// runs to the end of the post when nothing closes it. A marker that opens the post is a wrapper and
// goes. One further in is quoted, so it stays as text.
export const unwrapCdataMarkers: StringTransform = () => {
  return (html) => {
    const first = html.indexOf(cdataStart)

    if (first === -1) {
      return html
    }

    if (!leadingRegex.test(html.slice(0, first))) {
      return escapeMarkers(html)
    }

    const value = html.trim()
    let result = ''
    let position = 0
    let open = value.indexOf(cdataStart)

    while (open !== -1) {
      const start = open + cdataStart.length
      const close = value.indexOf(cdataEnd, start)

      result += value.slice(position, open)

      if (close === -1) {
        return `${result}${escapeMarkers(value.slice(start))}`
      }

      result += escapeMarkers(value.slice(start, close))
      position = close + cdataEnd.length
      open = value.indexOf(cdataStart, position)
    }

    return `${result}${value.slice(position)}`
  }
}
