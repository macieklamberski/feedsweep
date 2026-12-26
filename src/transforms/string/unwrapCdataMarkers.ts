import type { StringTransform } from '../../types.js'

const cdataStart = '<![CDATA['
const cdataEnd = ']]>'
const escapedCdataEnd = ']]&gt;'

// The markup before a marker that opens the post. WordPress writes an excerpt's inside a `<p>`.
const leadingRegex = /^(?:\s|<(?:p|div|br)\b[^<>]*>)*$/i

// Whether the end of the markup sits inside an open tag of this name.
const isInside = (markup: string, tag: string): boolean => {
  return markup.lastIndexOf(`<${tag}`) > markup.lastIndexOf(`</${tag}`)
}

// Entity-escaped CDATA markers decode to a literal <![CDATA[ … ]]> that reads as a comment, which
// runs to the end of the post when nothing closes it.
export const unwrapCdataMarkers: StringTransform = () => {
  return (html) => {
    const start = html.indexOf(cdataStart)

    if (start === -1) {
      return html
    }

    const before = html.slice(0, start)
    const after = html.slice(start + cdataStart.length)

    // Stripping the outer markers of nested or multiple blocks would splice unrelated segments.
    if (after.includes(cdataStart)) {
      return html
    }

    const isClosed = after.includes(cdataEnd)

    // A marker that opens the post wraps it. WordPress escapes the end of the wrapper.
    if (leadingRegex.test(before)) {
      const end = isClosed ? cdataEnd : escapedCdataEnd

      return `${before.trimStart()}${after.trimEnd().replace(end, '')}`
    }

    // A marker further in is mostly a script's own and hides it. One quoted in code that nothing
    // closes hides the rest of the post, so it stays as text.
    const markup = before.toLowerCase()

    if (!isClosed && (isInside(markup, 'code') || isInside(markup, 'pre'))) {
      return `${before}&lt;${cdataStart.slice(1)}${after}`
    }

    return html
  }
}
