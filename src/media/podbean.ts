import { getPathSegments, getQueryParam, isAnyOf } from 'trousse'
import type { WidgetResolver } from '../types.js'
import { paramValue } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import {
  matchUrl,
  pluginCarrierSelector,
  readCarrierUrlOnHosts,
  resolveNestedUrl,
} from '../utils/widgets.js'

const hosts = ['podbean.com']
const playerRoute = 'podcast-audio-video-blog-player'

// Podbean's Flash mp3 player, an `<embed>` or `<object>` whose swf query names the file in
// `audioPath`. Flash no longer runs, so it renders nothing.
export const podbeanFlashMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: [
    pluginCarrierSelector,
    // An Internet Explorer object names the swf in its `movie` param.
    'object[classid]',
  ].join(', '),
  extract: (element, context) => {
    const player =
      readCarrierUrlOnHosts(element, hosts, context) ??
      parseUrlOnHosts(matchUrl(paramValue(element, 'movie'), context), hosts)

    if (!player) {
      return
    }

    const [route] = getPathSegments(player)

    if (!isAnyOf(route, playerRoute)) {
      return
    }

    const src = resolveNestedUrl(getQueryParam(player, 'audioPath'), player, context)

    if (!src) {
      return
    }

    return {
      tag: 'audio',
      src,
    }
  },
}
