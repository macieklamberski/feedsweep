import type { TransformContext } from '../types.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { matchUrl } from '../utils/widgets.js'

const loaderPathRegex = /^\/a\/([^/]+)\.js$/i
const pagePathRegex = /^\/a\/([^/]+)$/i

// Older casts render as a .png rather than an .svg.
const renderPathRegex = /\/a\/([^/]+)\.(?:svg|png)/i

const readCastId = (
  url: string | undefined,
  regex: RegExp,
  context: TransformContext,
): string | undefined => {
  return parseUrlOnHosts(matchUrl(url, context), 'asciinema.org')?.pathname.match(regex)?.[1]
}

export const extractLoaderCastId = (
  url: string | undefined,
  context: TransformContext,
): string | undefined => {
  return readCastId(url, loaderPathRegex, context)
}

export const extractPageCastId = (
  url: string | undefined,
  context: TransformContext,
): string | undefined => {
  return readCastId(url, pagePathRegex, context)
}

export const extractRenderCastId = (
  url: string | undefined,
  context: TransformContext,
): string | undefined => {
  return readCastId(url, renderPathRegex, context)
}

// asciinema publishes a static SVG render of every cast beside the recording's page, and a
// fabricated id answers 404 on both.
export const composeCastImageUrl = (castId: string): string => {
  return `https://asciinema.org/a/${castId}.svg`
}

export const composeCastUrl = (castId: string): string => {
  return `https://asciinema.org/a/${castId}`
}
