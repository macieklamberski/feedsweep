import {
  composeQuery,
  encodePathSegment,
  getAnyOf,
  getPathSegments,
  getQueryParam,
  isAnyOf,
  isHostOf,
  isHostOrSubdomainOf,
  parseUrl,
  setKey,
  trimObject,
} from 'trousse'
import type { ResolveUrlEmbed } from '../types.js'
import { attr } from '../utils/dom.js'
import { filterUrlQuery } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver } from '../utils/widgets.js'

type Item = {
  id: string
  src: string
  url: string
}

const provider = 'arcgis'

const hosts = ['arcgis.com']
const portalHosts = ['arcgis.com', 'www.arcgis.com']
// An organization's own host, `{org}.maps.arcgis.com`. It serves anonymous readers only when the
// organization allows them, while the public host serves every public item.
const organizationHosts = ['maps.arcgis.com']
const storyMapsHosts = ['storymaps.arcgis.com']
const experienceHosts = ['experience.arcgis.com']

// The portal answers 404 to these paths in any other case.
const mapViewerPath = '/apps/mapviewer/index.html'
const classicEmbedPath = '/apps/Embed/index.html'
const embedViewerPath = '/home/webmap/embedViewer.html'
const onePanePath = '/home/webmap/templates/OnePane/basicviewer/embed.html'
const webMapPaths = [
  classicEmbedPath, // The Map Viewer Classic snippet
  mapViewerPath,
  embedViewerPath, // The Map Viewer Classic snippet
  onePanePath, // The retired OnePane template, which answers 404 for every web map
]
// The start position Map Viewer reads.
const mapViewerPositionParams = ['center', 'scale', 'level']
// The start position the embedded map element reads, which Map Viewer reads the same way.
const elementPositionAttributes = ['center', 'scale']
// The portal the embedded map element opens when it names none.
const defaultPortalUrl = 'https://www.arcgis.com'
// The start position and navigation the classic player reads, `marker` centring on a pin.
const classicEmbedPositionParams = ['extent', 'center', 'level', 'marker', 'find', 'feature']
// The only start position the classic embed viewer reads.
const embedViewerPositionParams = ['extent']
// StoryMaps answers either route word in any case.
const storyRoutes = ['stories', 'collections']
// `item` opens that item of a collection.
const collectionPositionParams = ['item']

// The app shell names the dashboard in the fragment. The retired Operations Dashboard shell 301s
// to the current one, which keeps the fragment.
const dashboardShellPaths = ['/apps/dashboards/index.html', '/apps/opsdashboard/index.html']

const instantPathRegex = /^\/apps\/instant\/([^/]+)\/index\.html$/i
const dashboardPathRegex = /^\/apps\/dashboards\/([^/]+)$/i
const dashboardFragmentRegex = /^#\/([^/?]+)/

// The box Map Viewer's and StoryMaps' iframe snippets write.
const sizes = {
  player: { height: 500 },
}

const composeItem = (id: string, src: string): Item => {
  return { id, src, url: src }
}

const readDashboardId = (url: URL): string | undefined => {
  // A fragment is never decoded or resolved, and the id goes into a path.
  if (isAnyOf(url.pathname, dashboardShellPaths)) {
    const fragmentId = url.hash.match(dashboardFragmentRegex)?.[1]

    if (!fragmentId) {
      return
    }

    return encodePathSegment(fragmentId)
  }

  return url.pathname.match(dashboardPathRegex)?.[1]
}

const composeClassicSource = (
  url: URL,
  path: string,
  webMapId: string,
  positionParams: Array<string>,
): string => {
  const query = composeQuery({ webmap: webMapId })
  const position = filterUrlQuery(url, (name) => isAnyOf(name, positionParams))

  return `https://www.arcgis.com${path}${query}${position.replace('?', '&')}`
}

// `configurableview` is what Map Viewer's iframe embed writes: the map without the viewer's
// title, panels and sign-in bar. It goes blank on the classic snippets' `extent`, a box with no
// wkid, so a classic carrier stays on its own player, which Esri still serves.
const composeWebMapSource = (url: URL, path: string, webMapId: string): string => {
  if (path === classicEmbedPath) {
    return composeClassicSource(url, path, webMapId, classicEmbedPositionParams)
  }

  if (path === embedViewerPath) {
    return composeClassicSource(url, path, webMapId, embedViewerPositionParams)
  }

  // Map Viewer refuses a web map saved before spec 2.0, which most OnePane maps are, so the
  // retired template moves to the classic embed viewer. Its `extent` is the same longitude and
  // latitude box OnePane wrote as `gcsextent`.
  if (path === onePanePath) {
    const extent = getQueryParam(url.searchParams, 'gcsextent')
    const query = composeQuery(trimObject({ webmap: webMapId, extent }, { keep: Boolean }))

    return `https://www.arcgis.com${embedViewerPath}${query}`
  }

  const query = composeQuery({ configurableview: 'true', webmap: webMapId })
  const src = `https://www.arcgis.com/apps/mapviewer/index.html${query}`
  const position = filterUrlQuery(url, (name) => isAnyOf(name, mapViewerPositionParams))

  return `${src}${position.replace('?', '&')}`
}

const readPortalItem = (url: URL): Item | undefined => {
  const webMapPath = getAnyOf(url.pathname, webMapPaths)

  if (webMapPath) {
    const webMapId = getQueryParam(url.searchParams, 'webmap')

    if (!webMapId) {
      return
    }

    // Map Viewer refuses a web map saved before spec 2.0, which a classic carrier can hold.
    const page = webMapPath === mapViewerPath ? mapViewerPath : embedViewerPath

    return {
      id: webMapId,
      src: composeWebMapSource(url, webMapPath, webMapId),
      url: `https://www.arcgis.com${page}${composeQuery({ webmap: webMapId })}`,
    }
  }

  const template = url.pathname.match(instantPathRegex)?.[1]

  if (template) {
    const appId = getQueryParam(url.searchParams, 'appid')

    if (!appId) {
      return
    }

    const query = composeQuery({ appid: appId })
    const src = `https://www.arcgis.com/apps/instant/${template}/index.html${query}`

    return composeItem(appId, src)
  }

  const dashboardId = readDashboardId(url)

  if (!dashboardId) {
    return
  }

  return composeItem(dashboardId, `https://www.arcgis.com/apps/dashboards/${dashboardId}`)
}

const readItem = (url: URL): Item | undefined => {
  if (isHostOf(url, portalHosts) || isHostOrSubdomainOf(url, organizationHosts)) {
    return readPortalItem(url)
  }

  const [route = '', itemId, ...rest] = getPathSegments(url)

  if (!itemId || rest.length) {
    return
  }

  const storyRoute = getAnyOf(route, storyRoutes)

  if (isHostOf(url, storyMapsHosts) && storyRoute) {
    const page = `https://storymaps.arcgis.com/${storyRoute}/${itemId}`
    const position = filterUrlQuery(url, (name) => isAnyOf(name, collectionPositionParams))

    return { id: itemId, src: `${page}${position}`, url: page }
  }

  if (isHostOf(url, experienceHosts) && isAnyOf(route, 'experience')) {
    return composeItem(itemId, `https://experience.arcgis.com/experience/${itemId}`)
  }
}

// ArcGIS Online's players for web maps, StoryMaps, Experience Builder apps, Instant Apps and
// Dashboards. Each names one item, whose id the item api answers whatever its kind.
export const arcgisResolveEmbed: ResolveUrlEmbed = (url, element) => {
  const item = readItem(url)

  if (!item) {
    return
  }

  return {
    provider,
    id: item.id,
    src: item.src,
    url: item.url,
    ...sizes.player,
    title: attr(element, 'title'),
  }
}

export const arcgisIframeEmbedResolver = createUrlEmbedResolver(hosts, arcgisResolveEmbed)

// The Embeddable Components map and the Maps SDK map, custom elements the `js.arcgis.com` loader
// builds into a map, so they render nothing once the loader is stripped. `center` is longitude
// first.
export const arcgisWidgetEmbedResolver = createMarkupEmbedResolver(
  'arcgis-embedded-map, arcgis-map[item-id]',
  (element) => {
    const itemId = attr(element, 'item-id')

    if (!itemId) {
      return
    }

    const params: Record<string, string> = { webmap: itemId }

    for (const name of elementPositionAttributes) {
      const value = attr(element, name)

      if (value) {
        setKey(params, name, value)
      }
    }

    const portalUrl = attr(element, 'portal-url') ?? defaultPortalUrl
    const url = parseUrl(`${mapViewerPath}${composeQuery(params)}`, portalUrl)

    if (!url) {
      return
    }

    return arcgisResolveEmbed(url, element)
  },
)
