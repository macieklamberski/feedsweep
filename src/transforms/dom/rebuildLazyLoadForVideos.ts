import { composeUrlHooks } from 'trousse'
import { hosts as vimeoHosts, vimeoResolveEmbed } from '../../embeds/vimeo.js'
import { hosts as youtubeHosts, youtubeResolveEmbed } from '../../embeds/youtube.js'
import type { DomTransform } from '../../types.js'
import { attr } from '../../utils/dom.js'
import { parseUrlOnHosts } from '../../utils/urls.js'
import { createIframe } from '../../utils/widgets.js'

const vimeoOrigin = 'https://vimeo.com'

// The player src a facade url names, on either platform the plugin supports.
const readPlayerSrc = (url: string | undefined): string | undefined => {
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
  const { resolveUrl } = composeUrlHooks(context)

  for (const anchor of document.querySelectorAll('a.preview-lazyload')) {
    // The plugin writes Vimeo's api path, `/videos/{id}`, in data-video-uri, which names no host.
    const uri = resolveUrl(attr(anchor, 'data-video-uri'), vimeoOrigin)
    let source: string | undefined

    for (const url of [uri, attr(anchor, 'href')]) {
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
