import { getQueryParam } from 'trousse'
import type { WidgetResolver } from '../types.js'
import { audioFileRegex, parseRepairedUrl } from '../utils/urls.js'
import { matchUrl, readCarrierUrl, resolveNestedUrl } from '../utils/widgets.js'

// A Tumblr audio post frames its player page, which a native <audio> cannot play. The page url
// names the file in its `audio_file` query value, so the file plays as the native element.
export const tumblrMediaResolver: WidgetResolver = {
  step: 'block',
  kind: 'media',
  selector: 'iframe.tumblr_audio_player',
  extract: (element, context) => {
    const player = parseRepairedUrl(matchUrl(readCarrierUrl(element), context))
    const file = player && resolveNestedUrl(getQueryParam(player, 'audio_file'), player, context)

    if (!file || !audioFileRegex.test(file)) {
      return
    }

    return { tag: 'audio', src: file }
  },
}
