import type { MatchedUrl } from 'trousse'
import { hosts as vimeoHosts, vimeoResolveEmbed } from '../../embeds/vimeo.js'
import { hosts as youtubeHosts, youtubeResolveEmbed } from '../../embeds/youtube.js'
import type { DomTransform } from '../../types.js'
import { attr } from '../../utils/dom.js'
import { getUrlHooks, parseUrlOnHosts } from '../../utils/urls.js'
import { createIframe, matchUrl } from '../../utils/widgets.js'

const vimeoOrigin = 'https://vimeo.com'

// The player src a facade url names, on either platform the plugin supports.
const readPlayerSrc = (url: MatchedUrl | undefined): string | undefined => {
  const youtube = parseUrlOnHosts(url, youtubeHosts)

  if (youtube) {
    return youtubeResolveEmbed(youtube)?.src
  }

  const vimeo = parseUrlOnHosts(url, vimeoHosts)

  if (vimeo) {
    return vimeoResolveEmbed(vimeo)?.src
  }
}

// Lazy Load for Videos ships a facade anchor with the watch url and builds the iframe on click.
export const rebuildLazyLoadForVideos: DomTransform = (context) => (document) => {
  const hooks = getUrlHooks(context)

  for (const anchor of document.querySelectorAll('a.preview-lazyload')) {
    // The plugin writes Vimeo's api path, `/videos/{id}`, in data-video-uri, which names no host.
    const uri = hooks.matchUrl(attr(anchor, 'data-video-uri'), vimeoOrigin)
    let source: string | undefined

    for (const url of [uri, matchUrl(attr(anchor, 'href'), context)]) {
      source = readPlayerSrc(url)

      if (source) {
        break
      }
    }

    if (!source) {
      continue
    }

    const facade = anchor.closest('.container-lazyload') ?? anchor
    const iframe = createIframe(document, source)

    const videoTitle = anchor.getAttribute('data-video-title')
    if (videoTitle) {
      iframe.setAttribute('title', videoTitle)
    }

    facade.replaceWith(iframe)
  }
}
