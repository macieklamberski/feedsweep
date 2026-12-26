import { getQueryParam, isAnyOf } from 'trousse'
import { hosts as jwplayerHosts } from '../../embeds/jwplayer.js'
import { composeTwitterStatusUrl } from '../../embeds/twitter.js'
import type { DomTransform, TransformContext } from '../../types.js'
import {
  completeNestedHost,
  digitsRegex,
  getUrlHooks,
  parseRepairedUrl,
  parseUrlOnHosts,
} from '../../utils/urls.js'
import { getNestedBaseUrl, matchNestedUrl, matchUrl, readCarrierUrl } from '../../utils/widgets.js'

const playerPath = '/res/scraper/embed/'
const tweetPath = '/res/community/twitter_embed/'

// The wrapper writes `jwplayer_video_url` into a script, so only a JW script is let through.
// It writes `video_url` into an iframe, so any http url is framed as written.
const readPlayerUrl = (wrapper: URL, context: TransformContext): string | undefined => {
  const { resolveUrl } = getUrlHooks(context)
  const baseUrl = getNestedBaseUrl(wrapper, context)
  const scriptUrl = getQueryParam(wrapper, 'jwplayer_video_url')

  if (scriptUrl) {
    if (!parseUrlOnHosts(matchNestedUrl(scriptUrl, wrapper, context), jwplayerHosts)) {
      return
    }

    return resolveUrl(completeNestedHost(scriptUrl), baseUrl)
  }

  const frameUrl = getQueryParam(wrapper, 'video_url')

  return frameUrl && resolveUrl(completeNestedHost(frameUrl), baseUrl)
}

const readTweetUrl = (wrapper: URL): string | undefined => {
  const id = getQueryParam(wrapper, 'id')
  const handle = getQueryParam(wrapper, 'screen_name')

  if (!id || !handle || !digitsRegex.test(id)) {
    return
  }

  return composeTwitterStatusUrl(handle, id)
}

const readInnerUrl = (iframe: Element, context: TransformContext): string | undefined => {
  const wrapper = parseRepairedUrl(matchUrl(readCarrierUrl(iframe), context))

  if (!wrapper) {
    return
  }

  if (isAnyOf(wrapper.pathname, playerPath)) {
    return readPlayerUrl(wrapper, context)
  }

  if (isAnyOf(wrapper.pathname, tweetPath)) {
    return readTweetUrl(wrapper)
  }
}

// RebelMouse's embed frames, served on each publisher's own domain, so the frame names the site
// and not the player. `/res/scraper/embed/` takes the player url in `jwplayer_video_url` or
// `video_url`, and `/res/community/twitter_embed/` takes a tweet's fields and answers 404.
export const unwrapRebelmouseEmbedFrames: DomTransform = (context) => {
  return (document) => {
    for (const iframe of document.querySelectorAll('iframe[src]')) {
      const url = readInnerUrl(iframe, context)

      if (!url) {
        continue
      }

      iframe.setAttribute('src', url)
    }
  }
}
