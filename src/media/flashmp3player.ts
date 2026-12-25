import { getPathSegments, getQueryParam, isAnyOf } from 'trousse'
import type { WidgetResolver } from '../types.js'
import { flashVar } from '../utils/dom.js'
import { completeNestedHost } from '../utils/urls.js'
import { pluginCarrierSelector, readCarrierUrlOnHosts } from '../utils/widgets.js'

const hosts = ['flash-mp3-player.net']

// The Flash MP3 Player widget, an `<object>` or `<embed>` whose `.swf` on flash-mp3-player.net
// answers 404, so it renders nothing.
export const flashMp3PlayerMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: pluginCarrierSelector,
  extract: (element, context) => {
    const parsed = readCarrierUrlOnHosts(element, hosts, context)

    if (!parsed) {
      return
    }

    const [route] = getPathSegments(parsed)

    if (!isAnyOf(route, 'medias')) {
      return
    }

    // The post's site holds a relative file, in the swf's query as in the flashvars.
    const declared = flashVar(element, 'mp3') ?? getQueryParam(parsed, 'mp3')

    if (!declared) {
      return
    }

    return {
      tag: 'audio',
      src: completeNestedHost(declared),
    }
  },
}
