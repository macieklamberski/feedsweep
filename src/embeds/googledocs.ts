import { composeQuery, getQueryParams, isAnyOf } from 'trousse'
import type { ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { createUrlEmbedResolver } from '../utils/widgets.js'
import { composeDriveThumbnail, getPathSegmentsWithoutWorkspace } from './googledrive.js'

const provider = 'googledocs'

// A doc shared by link is framed on `/preview` by its file id, and most such docs answer 401 on
// `/pub`. An `/edit` carrier is a pasted share link that draws the editor's chrome, so it is
// framed on `/preview` too, as is a bare `/document/d/{id}`, which redirects to `/edit`.
const sharedRoutes = ['', 'edit', 'preview']

// The parameters a shared doc's frame keeps. Every other one is dropped.
const sharedParams = [
  'tab', // The tab of the doc that shows
]

// The parameters a published doc's frame keeps. Every other one is dropped.
const publishedParams = [
  'embedded', // The embed view, which drops the published-by header and footer
]

const sizes = {
  player: { height: 500 },
}

// `/document/d/e/{token}` names a doc published to the web and `/document/d/{id}` names it by
// its Drive file id.
export const googledocsResolveEmbed: ResolveUrlEmbed = (url, element) => {
  const pathSegments = getPathSegmentsWithoutWorkspace(url)
  const [app, fileRoute, fileIdOrPublished, token] = pathSegments

  if (!isAnyOf(app, 'document') || !isAnyOf(fileRoute, 'd')) {
    return
  }

  const isPublished = isAnyOf(fileIdOrPublished, 'e')
  const docId = isPublished ? token : fileIdOrPublished
  const route = pathSegments.slice(isPublished ? 4 : 3).join('/')
  const isShared = isAnyOf(route, sharedRoutes)

  if (!docId) {
    return
  }

  if (!isShared && !isAnyOf(route, 'pub')) {
    return
  }

  // A publish token answers 404 on `/edit` and `/preview`.
  if (isPublished && isShared) {
    return
  }

  const docPath = isPublished ? `e/${docId}` : docId
  const query = composeQuery(getQueryParams(url, isShared ? sharedParams : publishedParams))

  return {
    provider,
    id: docId,
    src: `https://docs.google.com/document/d/${docPath}/${isShared ? 'preview' : 'pub'}${query}`,
    // `/edit` is the page of a doc shared by link.
    url: `https://docs.google.com/document/d/${docPath}/${isShared ? 'edit' : 'pub'}`,
    thumbnail: isShared ? composeDriveThumbnail(docId) : undefined,
    ...sizes.player,
    title: attr(element, 'title'),
  }
}

export const googledocsEmbedResolver = createUrlEmbedResolver(
  ['docs.google.com'],
  googledocsResolveEmbed,
)
