import { getPathSegments, getQueryParam, isAnyOf } from 'trousse'
import type { WidgetResolver } from '../types.js'
import { flashVar } from '../utils/dom.js'
import { pluginCarrierSelector, readCarrierUrlOnHosts, resolveNestedUrl } from '../utils/widgets.js'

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

    const declared =
      flashVar(element, 'mp3') ?? resolveNestedUrl(getQueryParam(parsed, 'mp3'), parsed, context)
    if (!declared) {
      return
    }

    return {
      tag: 'audio',
      src: declared,
    }
  },
}
