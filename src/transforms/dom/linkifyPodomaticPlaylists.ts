import { getSubdomain, isAnyOf, type MatchedUrl, startsWithAnyOf } from 'trousse'
import { composePodcastUrl } from '../../embeds/podomatic.js'
import type { DomTransform } from '../../types.js'
import { flashVar } from '../../utils/dom.js'
import { parseUrlOnHosts } from '../../utils/urls.js'
import {
  createLink,
  matchUrl,
  pluginCarrierSelector,
  readCarrierUrlOnHosts,
} from '../../utils/widgets.js'

const podomaticHost = 'podomatic.com'
const playerPath = '/swf/jwplayer'
const playlistPath = '/mrss_stream.xml'

const readSubdomain = (url: URL | MatchedUrl | undefined): string | undefined => {
  if (!url) {
    return
  }

  const sub = getSubdomain(url, podomaticHost)

  if (sub === 'www') {
    return
  }

  return sub
}

// Podomatic's Flash JW Player set to a podcast's whole feed, `file={sub}.podomatic.com/
// mrss_stream.xml`. Flash no longer runs, so it renders nothing, and the playlist's episodes are
// played only by a player keyed on a numeric podcast id, so the podcast's page is linked instead.
export const linkifyPodomaticPlaylists: DomTransform = (context) => (document) => {
  for (const element of document.querySelectorAll(pluginCarrierSelector)) {
    const player = readCarrierUrlOnHosts(element, podomaticHost, context)

    if (!player || !startsWithAnyOf(player.pathname, playerPath)) {
      continue
    }

    const file = matchUrl(flashVar(element, 'file'), context)
    const playlist = parseUrlOnHosts(file, podomaticHost)

    if (!isAnyOf(playlist?.pathname, playlistPath)) {
      continue
    }

    const sub =
      readSubdomain(playlist) ?? readSubdomain(matchUrl(flashVar(element, 'viral.link'), context))

    if (!sub) {
      continue
    }

    element.replaceWith(createLink(document, composePodcastUrl(sub)))
  }
}
