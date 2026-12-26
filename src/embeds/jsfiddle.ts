import { getPathSegments, isAnyOf } from 'trousse'
import type { TransformContext } from '../types.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { matchUrl } from '../utils/widgets.js'

const hosts = ['jsfiddle.net']

// Every embed spelling redirects onto the fiddle's own page, which allows framing, so that page
// is what the loader gets rebuilt onto.
export const composeFiddleUrl = (
  url: string | undefined,
  context: TransformContext,
): string | undefined => {
  const parsed = parseUrlOnHosts(matchUrl(url, context), hosts)
  const segments = parsed ? getPathSegments(parsed) : []
  // The loader path is `/{author}/{slug}/{version}/embed/{panels}/`, with the author and the
  // version each optional.
  const route = segments.findIndex((segment) => isAnyOf(segment, 'embed'))
  const fiddle = route > 0 ? segments.slice(0, route) : []

  if (!fiddle.length) {
    return
  }

  return `https://jsfiddle.net/${fiddle.join('/')}/`
}
