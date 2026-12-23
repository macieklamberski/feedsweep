import { getPathSegments, isAnyOf } from 'trousse'
import type { TransformContext } from '../types.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { matchUrl } from '../utils/widgets.js'

const hosts = ['gofundme.com']

// The share dialog's embed code writes `/f/{slug}/widget/{size}?sharesheet=…`, with Large checked
// by default, and every size frames the same campaign.
export const composeEmbedUrl = (
  url: string | undefined,
  context: TransformContext,
): string | undefined => {
  const parsed = parseUrlOnHosts(matchUrl(url, context), hosts)
  const [route, slug] = parsed ? getPathSegments(parsed) : []

  if (!isAnyOf(route, 'f') || !slug) {
    return
  }

  return `https://www.gofundme.com/f/${slug}/widget/large`
}
