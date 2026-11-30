import { toMap } from 'trousse'
import type { ResolveUrlEmbed } from '../types.js'
import { flashVar } from '../utils/dom.js'
import { parseUrlOnHosts } from '../utils/urls.js'
import { createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'guardian'

const hosts = ['embed.theguardian.com']

// `/embed/video/{section}/video/{yyyy}/{mon}/{dd}/{slug}`.
// The video's page is the same path on `www`, and a real path answers 200 where a fabricated
// slug 404s.
const playerPathRegex = /^\/embed\/video\/([^/]+\/video\/[^/]+\/[^/]+\/[^/]+\/[^/]+)$/

// The path dates the video, and the month is the three-letter English abbreviation on every
// edition. A path states a day and not a moment, so `date` carries the calendar day alone, and
// a name outside the twelve months leaves it unstated.
const pathDateRegex = /^[a-z0-9-]+\/video\/(\d{4})\/([a-z]+)\/(0[1-9]|[12]\d|3[01])\//

const monthNumbers = toMap({
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
})

const readDate = (path: string): string | undefined => {
  const parts = pathDateRegex.exec(path)

  if (!parts) {
    return
  }

  const month = monthNumbers.get(parts[2])

  if (!month) {
    return
  }

  return `${parts[1]}-${month}-${parts[3]}`
}

const sizes = {
  // Measured 2026-09-07 in a browser at 300, 600 and 900 pixels wide: the `<video>` is 169, 338
  // and 506 tall and is the whole page, so the height is 16:9 of the width with nothing around it.
  player: { ratio: '16/9' },
}

export const guardianResolveEmbed: ResolveUrlEmbed = (url) => {
  const path = playerPathRegex.exec(url.pathname)?.[1]

  if (!path) {
    return
  }

  return {
    provider,
    id: path,
    src: `https://embed.theguardian.com/embed/video/${path}`,
    url: `https://www.theguardian.com/${path}`,
    ...sizes.player,
    date: readDate(path),
  }
}

// The Guardian's video player iframe, `embed.theguardian.com/embed/video/{path}`, whose path is the
// video page's own.
export const guardianIframeEmbedResolver = createUrlEmbedResolver(hosts, guardianResolveEmbed)

const flashHosts = ['guardian.co.uk', 'theguardian.com']

const flashPlayerPathRegex = /^\/video\/embed\/?$/i
const endpointPathRegex = /^(?<path>\/.+)\/json$/i

// The retired Flash player, `guardian.co.uk/video/embed`, names the video in its `endpoint`
// flashvar, `{page}/json`, and the page's path plays on today's player.
export const guardianFlashEmbedResolver = createUrlEmbedResolver(
  flashHosts,
  (url, element, context) => {
    if (!flashPlayerPathRegex.test(url.pathname)) {
      return
    }

    const endpoint = parseUrlOnHosts(matchUrl(flashVar(element, 'endpoint'), context), flashHosts)
    const path = endpointPathRegex.exec(endpoint?.pathname ?? '')?.groups?.path

    if (!path) {
      return
    }

    // biome-ignore lint/plugin/noBareNewUrl: The host is fixed, so this cannot throw.
    const playerUrl = new URL(`https://embed.theguardian.com/embed/video${path}`)

    return guardianResolveEmbed(playerUrl)
  },
)
