import { decodeHTMLStrict } from 'entities'
import {
  collapseWhitespace,
  decodePathSegment,
  getHostname,
  getPathSegments,
  isHostOrSubdomainOf,
  isString,
  type Nullish,
  trimString,
} from 'trousse'
import type { DomTransform, EmbedResolverResult, Enclosure, TransformContext } from '../../types.js'
import {
  buildUrlFingerprint,
  enclosureMarker,
  hasMediaFilePath,
  isEnclosureKind,
  isFileElement,
  isPlayableFile,
  prepareEnclosures,
  readEnclosure,
} from '../../utils/enclosures.js'
import { findPosterEvidence, getImageFingerprint } from '../../utils/images.js'
import { cleanLoadedUrl, cleanUrl, flashFileRegex, imageFileRegex } from '../../utils/urls.js'
import {
  createCaptionedFigure,
  createEmbedPlaceholder,
  createFilePlaceholder,
  createImage,
  createMediaElement,
  matchUrl,
  prepareEmbedMetadata,
  resolveEmbedProbe,
  setDimensions,
} from '../../utils/widgets.js'

// Text a publishing tool wrote where a description would go, lowercased.
const placeholderCaptions = [
  'thumbnail', // Duda
  'main image', // Duda
  'getassetsmediafromrepository', // Newsweek Polska
  'undefined', // A Mastodon client posting an image with no alt text
]

const mediaTags = ['audio', 'video'] as const

// A single token holding a digit, an underscore or a hyphen: an upload's file name.
const fileNameRegex = /^[\w.-]*[\d_-][\w.-]*$/

// The audio and video enclosure branches below produce the native element for a media result.
const resolveEnclosure = (
  url: string,
  enclosure: Enclosure,
  document: Document,
  context: TransformContext,
): Promise<EmbedResolverResult | undefined> => {
  const probe = document.createElement('iframe')
  probe.setAttribute('src', url)
  setDimensions(probe, enclosure)

  // The feed's MIME type, the one hint an item url serving every kind has about which player
  // fits. `type` is the attribute an `<embed>` or `<object>` carrier states it in.
  if (enclosure.type) {
    probe.setAttribute('type', enclosure.type)
  }

  return resolveEmbedProbe(probe, context.widgetResolvers, context)
}

// Whether the enclosure's own url leads to a page. One a resolver claims, such as
// `youtube.com/watch`, does, and so does a video by medium alone with no file in its path.
const isPageEnclosure = async (
  enclosure: Enclosure,
  document: Document,
  context: TransformContext,
): Promise<boolean> => {
  if (!enclosure.url || hasMediaFilePath(enclosure)) {
    return false
  }

  const isMedia = mediaTags.some((tag) => isEnclosureKind(enclosure, tag))

  if (isMedia && !isPlayableFile(enclosure)) {
    return true
  }

  return !!(await resolveEnclosure(enclosure.url, enclosure, document, context))
}

// An enclosure whose player url a hook refuses is left with its own url, and one whose url is a
// page is left with nothing.
const dropRefusedPlayer = async (
  enclosure: Enclosure,
  document: Document,
  context: TransformContext,
): Promise<Enclosure | undefined> => {
  if (!enclosure.playerUrl || cleanLoadedUrl(enclosure.playerUrl, context)) {
    return enclosure
  }

  if (!isPlayableFile(enclosure) && (await isPageEnclosure(enclosure, document, context))) {
    return
  }

  return { ...enclosure, playerUrl: undefined }
}

// Whether a hook refuses the enclosure's player and its own url is nothing to show instead.
const isRefusedPage = async (
  enclosure: Enclosure,
  document: Document,
  context: TransformContext,
): Promise<boolean> => {
  const source = enclosure.playerUrl ?? enclosure.url

  if (!source) {
    return false
  }

  const player = await resolveEnclosure(source, enclosure, document, context)

  if (!player?.src || cleanLoadedUrl(player.src, context)) {
    return false
  }

  return !cleanUrl(enclosure.url, context) || isPageEnclosure(enclosure, document, context)
}

// TODO: render the enclosure title and description, <audio> and <video> have no caption slot.
const createNativeMediaElement = (
  document: Document,
  tag: 'audio' | 'video',
  src: string,
  enclosure: Enclosure,
  context: TransformContext,
): HTMLElement => {
  return createMediaElement(document, {
    tag,
    src,
    poster: cleanUrl(enclosure.thumbnails?.[0]?.url, context),
    width: enclosure.width,
    height: enclosure.height,
  })
}

const injectImageEnclosure = (
  document: Document,
  enclosure: Enclosure,
  src: string,
): HTMLElement | undefined => {
  if (!isEnclosureKind(enclosure, 'image')) {
    return
  }

  return createImage(document, {
    src,
    alt: enclosure.title,
    width: enclosure.width,
    height: enclosure.height,
  })
}

// A media:description on an image is the photo's caption on most feeds that send one. The rest
// repeat the title, the item's title or the item's own text, which a caption would show twice.
const readImageCaption = (
  enclosure: Enclosure,
  document: Document,
  context: TransformContext,
): string | undefined => {
  // A feed that escapes the caption twice does the same to its title and its body.
  const normalize = (value: Nullish<string>): string => {
    return collapseWhitespace(decodeHTMLStrict(isString(value) ? value : ''))?.toLowerCase() ?? ''
  }

  const caption = trimString(enclosure.description)
  const normalized = normalize(caption)

  if (!caption || placeholderCaptions.includes(normalized)) {
    return
  }

  if (fileNameRegex.test(caption) || imageFileRegex.test(caption)) {
    return
  }

  if (normalized === normalize(enclosure.title) || normalized === normalize(context.articleTitle)) {
    return
  }

  if (normalize(document.body.textContent).includes(normalized)) {
    return
  }

  return caption
}

// The feed carries the publisher's real thumbnail, title and duration, where a resolver only
// composes a thumbnail from the url, like YouTube's hqdefault.
const mergeEnclosureMetadata = (
  resolved: EmbedResolverResult | undefined,
  enclosure: Enclosure,
  context: TransformContext,
): Partial<EmbedResolverResult> => {
  return {
    ...(resolved ?? { width: enclosure.width, height: enclosure.height }),
    thumbnail: cleanUrl(enclosure.thumbnails?.[0]?.url, context) ?? resolved?.thumbnail,
    title: enclosure.title ?? resolved?.title,
    description: enclosure.description ?? resolved?.description,
    duration: enclosure.duration ?? resolved?.duration,
  }
}

// The attribute the injected element carries its source in: `src` on native audio, video,
// and img elements, `data-embed-src` on embed placeholders, `data-file-url` on file placeholders.
const getInjectedSource = (element: Element): string | null => {
  return (
    element.getAttribute('src') ??
    element.getAttribute('data-embed-src') ??
    element.getAttribute('data-file-url')
  )
}

// A file with no title is named by the last segment of its path, or by its host when the path
// has none.
const getFileName = (enclosure: Enclosure, url: string): string => {
  if (enclosure.title) {
    return enclosure.title
  }

  const segment = getPathSegments(url).pop()

  if (!segment) {
    return getHostname(url) ?? url
  }

  return decodePathSegment(segment) ?? segment
}

// An enclosure rides outside the item body, so the content alone never shows its media.
export const injectEnclosures: DomTransform = (context) => {
  const enclosures = context.enclosures

  if (!enclosures?.length) {
    return () => {}
  }

  const feedImageFingerprints = new Set(
    context.feedImageUrls?.map((url) => getImageFingerprint(url, context)),
  )

  return async (document) => {
    const created: Array<HTMLElement> = []
    const files: Array<HTMLElement> = []
    const captions = new Map<HTMLElement, string>()

    const hasContentImage = !!document.querySelector('img[src], picture')
    const thumbnailed = [...document.querySelectorAll('[data-embed-thumbnail]')]

    const accepted: Array<Enclosure> = []

    for (const enclosure of enclosures) {
      const published = readEnclosure(enclosure, document, context)
      const read = await dropRefusedPlayer(published, document, context)

      if (!read) {
        continue
      }

      // A group shows one member, so a page whose player is refused must not win over a file.
      if (read.groupIndex !== undefined && (await isRefusedPage(read, document, context))) {
        continue
      }

      accepted.push(read)
    }

    for (const prepared of prepareEnclosures(accepted, context)) {
      // A player page listed beside its file becomes the file's player url only here.
      const enclosure = await dropRefusedPlayer(prepared, document, context)

      if (!enclosure) {
        continue
      }

      // The embeddable URL: a media:player console (when present) is the canonical thing to
      // embed, otherwise the content URL. Enclosures come from untrusted feed data that
      // doesn't honor the required-`url` type, so guard before any URL handling.
      const embedSource = enclosure.playerUrl ?? enclosure.url

      if (!embedSource) {
        continue
      }

      // Whatever this enclosure becomes, a player or a native element, the reader loads this url,
      // so an enclosure stating one the caller's hooks refuse is not injected at all.
      const src = cleanUrl(embedSource, context)

      if (!src) {
        continue
      }

      const resolved = await resolveEnclosure(embedSource, enclosure, document, context)

      // Only an enclosure no resolver claimed reaches the Flash checks, and a resolver rebuilds
      // the console url of every platform it knows. What is left is a .swf, and no browser has
      // run one since 2021: framing it shows an empty box, playing it plays nothing.
      const framesFlash =
        !resolved && !!enclosure.playerUrl && flashFileRegex.test(enclosure.playerUrl)

      let isPlayerRefused = false

      // A resolver match, or an explicit player URL (embeddable by the Media RSS spec even
      // when no resolver claims it), produces an embed placeholder.
      if (resolved || (enclosure.playerUrl && !framesFlash)) {
        const metadata = mergeEnclosureMetadata(resolved, enclosure, context)

        // A resolver rebuilds the src from the parsed id. Without one the enclosure's own
        // URL stands in.
        const prepared = prepareEmbedMetadata(metadata, context)
        isPlayerRefused = !!metadata.src && !prepared.src

        if (!isPlayerRefused) {
          created.push(createEmbedPlaceholder(document, { ...prepared, src: prepared.src ?? src }))
          continue
        }
      }

      // The enclosure's own file is what is left to render, and a dropped Flash player means
      // `src` is the console's url, not the file's.
      const mediaSource = framesFlash || isPlayerRefused ? cleanUrl(enclosure.url, context) : src

      // A Flash file carries a medium or a type that would send it to the audio or video branch,
      // where the reader gets a player pointed at bytes it cannot decode.
      if (!mediaSource || !enclosure.url || flashFileRegex.test(enclosure.url)) {
        continue
      }

      if (isPlayerRefused && (await isPageEnclosure(enclosure, document, context))) {
        continue
      }

      const mediaTag = mediaTags.find((tag) => isEnclosureKind(enclosure, tag))

      if (mediaTag) {
        created.push(createNativeMediaElement(document, mediaTag, mediaSource, enclosure, context))
        continue
      }

      // Whatever is neither playable nor a picture is a file to download: a document, an archive,
      // a torrent, a file of unknown type.
      if (!isEnclosureKind(enclosure, 'image')) {
        files.push(
          createFilePlaceholder(document, {
            url: mediaSource,
            name: getFileName(enclosure, mediaSource),
            type: enclosure.type ?? enclosure.medium,
            size: enclosure.length,
          }),
        )
        continue
      }

      // WordPress attaches the author's gravatar as a per-item media:content image, and Substack
      // fills the enclosure of a post with no cover with the publication logo.
      if (
        isHostOrSubdomainOf(matchUrl(enclosure.url, context), context.avatarImageHosts) ||
        feedImageFingerprints.has(getImageFingerprint(enclosure.url, context))
      ) {
        continue
      }

      // An image enclosure is almost always the lead image, scaled or cropped, on another url.
      // Beside a player's thumbnail only the image tied to that player is its poster again, and a
      // featured photo still shows.
      const isThumbnail = thumbnailed.some((player) => {
        return findPosterEvidence(mediaSource, player, context)
      })

      if (hasContentImage || isThumbnail) {
        continue
      }

      const imageElement = injectImageEnclosure(document, enclosure, mediaSource)

      if (!imageElement) {
        continue
      }

      const caption = readImageCaption(enclosure, document, context)
      created.push(imageElement)

      if (caption) {
        captions.set(imageElement, caption)
      }
    }

    // A source already on the page, put there by a previous run or by an earlier entry in this
    // one, would show up twice. A feed naming one file twice does it, and so does an item whose
    // enclosures all inherit the same media:embed. Sources compare by fingerprint, so a tracking
    // parameter or a second spelling does not make two copies of one file look like two files.
    const injectedSources = new Set<string>()

    for (const element of document.querySelectorAll(`[${enclosureMarker}]`)) {
      const source = getInjectedSource(element)

      if (source) {
        injectedSources.add(buildUrlFingerprint(source, isFileElement(element), context))
      }
    }

    const isNewSource = (element: HTMLElement): boolean => {
      const source = getInjectedSource(element)

      if (!source) {
        return true
      }

      const fingerprint = buildUrlFingerprint(source, isFileElement(element), context)

      if (injectedSources.has(fingerprint)) {
        return false
      }

      injectedSources.add(fingerprint)

      return true
    }

    const injected = created.filter(isNewSource)
    const injectedFiles = files.filter(isNewSource)

    // Tag each injected element so the optional stripDuplicateEnclosures pass can
    // recognize it as injected media, not the item's own content.
    for (const element of [...injected, ...injectedFiles]) {
      element.setAttribute(enclosureMarker, '')
    }

    // A forward loop of prepends reverses the enclosure order.
    for (let index = injected.length - 1; index >= 0; index--) {
      const element = injected[index]
      const caption = captions.get(element)

      document.body.prepend(caption ? createCaptionedFigure(document, element, caption) : element)
    }

    // Players open the item, files close it: a download is what the reader reaches for after
    // reading, not before.
    document.body.append(...injectedFiles)
  }
}
