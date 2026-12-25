import { getPathSegments, getQueryParam, isAnyOf, type MatchedUrl } from 'trousse'
import type { EmbedResolverResult, ResolveUrlEmbed } from '../types.js'
import { flashVar } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createUrlEmbedResolver, matchNestedUrl, matchUrl } from '../utils/widgets.js'

const provider = 'corriere'

const sizes = {
  player: { ratio: '16/9' },
}

// The regional `video.corrieredelmezzogiorno.corriere.it` keeps its own videos, which
// `video.corriere.it` answers with a 404, so the frame host is not widened to `corriere.it`.
const hosts = ['video.corriere.it']
const flashHosts = ['corriereobjects.it']

const rssFileRegex = /^video_(.+)\.rss$/i

const composeEmbed = (id: string): EmbedResolverResult => {
  return {
    provider,
    id,
    src: `https://video.corriere.it/video-embed/${id}`,
    url: `https://video.corriere.it/x/${id}`,
    ...sizes.player,
  }
}

// The retired players named the video by its feed, `…/widget/content/video/rss/video_{id}.rss`,
// and the id is the one the current player takes.
const readFeedVideo = (value: MatchedUrl | undefined): EmbedResolverResult | undefined => {
  const feed = parseUrlOnHosts(value, flashHosts)

  if (!feed) {
    return
  }

  const id = rssFileRegex.exec(getPathSegments(feed).at(-1) ?? '')?.[1]

  if (!id) {
    return
  }

  return composeEmbed(id)
}

// Corriere della Sera's player, `video.corriere.it/video-embed/{id}`, and two retired players
// that render nothing: the Flash widget `static2.video.corriereobjects.it/widget/swf/`, with the
// feed in the `videoUrl` flashvar, and `video.corriere.it/widget/players/`, in the `videoId` query.
export const corriereResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  const flash = parseUrlOnHosts(url, flashHosts)

  if (flash) {
    const [widget, swf, , ...rest] = getPathSegments(flash)

    if (!isAnyOf(widget, 'widget') || !isAnyOf(swf, 'swf') || rest.length > 0) {
      return
    }

    return readFeedVideo(matchUrl(flashVar(element, 'videoUrl'), context))
  }

  const segments = getPathSegments(url)

  if (segments.length === 3) {
    const [widget, players] = segments

    if (!isAnyOf(widget, 'widget') || !isAnyOf(players, 'players')) {
      return
    }

    return readFeedVideo(matchNestedUrl(getQueryParam(url, 'videoId'), url, context))
  }

  if (segments.length === 2) {
    const [videoEmbed, id] = segments

    if (!isAnyOf(videoEmbed, 'video-embed')) {
      return
    }

    return composeEmbed(id)
  }
}

export const corriereEmbedResolver = createUrlEmbedResolver(
  [...hosts, ...flashHosts],
  corriereResolveEmbed,
)
