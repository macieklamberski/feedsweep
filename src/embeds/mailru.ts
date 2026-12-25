import { encodePathSegment, getQueryParam, isHostOrSubdomainOf, parseMatchedUrl } from 'trousse'
import type {
  EmbedRenderHint,
  EmbedResolverResult,
  ResolveUrlEmbed,
  TransformContext,
} from '../types.js'
import { attr, flashVar } from '../utils/dom.js'
import * as styles from '../utils/styles.js'
import { parseUrlOnHosts, placeholderBaseUrl } from '../utils/urls.js'
import {
  createMarkupEmbedResolver,
  createUrlEmbedResolver,
  matchNestedUrl,
  matchUrl,
  readCarrierUrlOnHosts,
} from '../utils/widgets.js'

const provider = 'mailru'

const sizes = {
  player: { ratio: '16/9' },
}

// `my.mail.ru` serves the player, `api.video.mail.ru` was the host of the older embed and no
// longer resolves, and `img.mail.ru` and the `imgsmail.ru` asset hosts served the Flash player.
const hosts = ['my.mail.ru', 'api.video.mail.ru', 'img.mail.ru', 'imgsmail.ru']
// The asset hosts also serve images, so only their `/r` Flash route is read.
const flashHosts = ['img.mail.ru', 'imgsmail.ru']

const numericPathRegex = /^\/video\/embed\/([^/]+)\/?$/i
// api.video.mail.ru/videos/embed/{type}/{user}/{album}/{n}.html is dead, and the same path on
// videoapi.my.mail.ru 301s to my.mail.ru/{type}/{user}/video/embed/{album}/{n}.
const legacyPathRegex = /^\/videos\/embed\/(.+)\.html$/i
const modernPathRegex = /^\/([^/]+)\/([^/]+)\/video\/embed\/([^/]+)\/([^/]+)\/?$/i
// {type}/{user}/{album}/{counter}.
const subjectRegex = /^([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)$/
const flashPlayerPathRegex = /^\/r\/video2?\/\w+\.swf$/i
// The older Flash players took `par={host}/{type}/{user}/{album}/${counter}$0${duration}`.
const flashParPathRegex = /^\/([^/]+\/[^/]+\/[^/]+)\/\$([^$/]+)\$[^/]*$/
const leadingSlashRegex = /^\//
// The span's preview, `pic?url=https://my.mail.ru/+/video/url/{shard}/{videoId}`, names the numeric
// id the my.mail.ru iframe of the same video carries.
const previewVideoIdRegex = /^\/\+\/video\/url\/[^/]+\/([^/]+)$/i

const composeNumeric = (videoId: string): EmbedResolverResult => {
  return {
    provider,
    id: videoId,
    src: `https://my.mail.ru/video/embed/${videoId}`,
    ...sizes.player,
  }
}

const composeSubject = (subject: string): EmbedResolverResult | undefined => {
  const match = subjectRegex.exec(subject)

  if (!match) {
    return
  }

  const [, type, user, album, counter] = match
  // A Flash or span subject comes out decoded, and each of its parts goes into a path.
  const [typeSegment, userSegment, albumSegment, counterSegment] = [type, user, album, counter].map(
    encodePathSegment,
  )
  const owner = `${typeSegment}/${userSegment}`

  return {
    provider,
    // my.mail.ru/+/video/meta/{type}/{user}/{n} answers with the title, the poster and the duration
    // for a real video and 404 for an invented one.
    id: `${type}/${user}/${album}/${counter}`,
    src: `https://my.mail.ru/${owner}/video/embed/${albumSegment}/${counterSegment}`,
    url: `https://my.mail.ru/${owner}/video/${albumSegment}/${counterSegment}.html`,
    ...sizes.player,
    author: user,
  }
}

const resolveTarget = (
  url: URL,
  element: Element | undefined,
  context: TransformContext | undefined,
): EmbedResolverResult | undefined => {
  const parsed = parseUrlOnHosts(url, hosts)

  if (!parsed) {
    return
  }

  if (isHostOrSubdomainOf(parsed, flashHosts)) {
    if (!flashPlayerPathRegex.test(parsed.pathname)) {
      return
    }

    const movieSrc = getQueryParam(parsed, 'movieSrc') ?? flashVar(element, 'movieSrc')

    if (movieSrc) {
      return composeSubject(movieSrc)
    }

    const parUrl = matchNestedUrl(getQueryParam(parsed, 'par'), parsed, context)
    const par = flashParPathRegex.exec(parseMatchedUrl(parUrl)?.pathname ?? '')

    if (!par) {
      return
    }

    return composeSubject(`${par[1]}/${par[2]}`)
  }

  const videoId = numericPathRegex.exec(parsed.pathname)?.[1]

  if (videoId) {
    return composeNumeric(videoId)
  }

  const legacySubject = legacyPathRegex.exec(parsed.pathname)?.[1]

  if (legacySubject) {
    return composeSubject(legacySubject)
  }

  const modern = modernPathRegex.exec(parsed.pathname)

  if (!modern) {
    return
  }

  return composeSubject(modern.slice(1).join('/'))
}

const readPreviewVideoId = (
  thumbnail: string | undefined,
  context: TransformContext,
): string | undefined => {
  const preview = parseMatchedUrl(matchUrl(thumbnail, context), placeholderBaseUrl)
  const nested = preview && matchNestedUrl(getQueryParam(preview, 'url'), preview, context)
  const video = parseMatchedUrl(nested, placeholderBaseUrl)

  return previewVideoIdRegex.exec(video?.pathname ?? '')?.[1]
}

export const mailruResolveEmbed: ResolveUrlEmbed = (url, element, context) => {
  const target = resolveTarget(url, element, context)

  if (!target) {
    return
  }

  return {
    ...target,
    title: attr(element, 'title'),
  }
}

// A Mail.ru video: the my.mail.ru iframe, the dead api.video.mail.ru embed or the Flash player.
export const mailruIframeEmbedResolver = createUrlEmbedResolver(hosts, mailruResolveEmbed)

// A my.mail.ru journal post's video: a span only Mail.ru's own page script turned into its player,
// naming the video as `/{type}/{user}/{album}/{counter}`.
export const mailruWidgetEmbedResolver = createMarkupEmbedResolver(
  '.b-history-event__videoevent-object[data-videoplayer-moviesrc]',
  (element, context) => {
    const movieSrc = attr(element, 'data-videoplayer-moviesrc')?.replace(leadingSlashRegex, '')
    const subject = movieSrc ? composeSubject(movieSrc) : undefined

    if (!subject) {
      return
    }

    const thumbnail = styles.bgImage(element)
    const videoIds = [subject.id, readPreviewVideoId(thumbnail, context)]
    const frames = Array.from(element.ownerDocument.querySelectorAll('iframe[src]'))

    // A republished card sits beside the my.mail.ru iframe of the same video, which already plays.
    for (const frame of frames) {
      const frameUrl = readCarrierUrlOnHosts(frame, hosts, context)
      const framedId = frameUrl && mailruResolveEmbed(frameUrl)?.id

      if (framedId && videoIds.includes(framedId)) {
        return
      }
    }

    return {
      ...subject,
      thumbnail,
    }
  },
)

export const mailruRenderHint: EmbedRenderHint = {
  provider,
  // The player reads autoplay off its flashVars for truth, and refuses the start on a mobile user
  // agent whatever the value says.
  autoplayParams: { autoplay: '1' },
}
