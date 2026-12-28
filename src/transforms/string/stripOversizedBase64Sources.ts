import type { StringTransform } from '../../types.js'

// The lookahead ends at the first `;base64,`, and `\k<header>` takes what it read.
const base64SrcRegex =
  /(?<prefix>(?:src|srcset|poster)=["'])data:(?=(?<header>[^"']*?;base64,))\k<header>[^"']*(?<suffix>["'])/g

// Base64 images can be megabytes of text that bloat DOM-tree memory.
// Strip oversized ones before parsing: keep the attribute, drop the payload.
const maxBase64Size = 50 * 1024

// Base64 image sources can be megabytes of text that bloat DOM-tree memory once parsed.
export const stripOversizedBase64Sources: StringTransform = () => {
  return (html) => {
    return html.replace(base64SrcRegex, (match, prefix, _header, suffix) => {
      if (match.length < maxBase64Size) {
        return match
      }

      return `${prefix}${suffix}`
    })
  }
}
