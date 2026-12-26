import { parseSrcset as parseRawSrcset } from 'srcset'
import {
  collapseWhitespace,
  decodePercent,
  escapeRegex,
  getPathSegments,
  getQueryParam,
  isAnyOf,
  type Nullish,
  normalizeUrl,
  parseMatchedUrl,
  parseUrl,
  toMap,
  trimString,
} from 'trousse'
import { extractVideoId, hosts as youtubeHosts } from '../embeds/youtube.js'
import type { TransformContext } from '../types.js'
import { pixelDimensionLimit } from './dom.js'
import {
  getUrlHooks,
  imageFileRegex,
  isFileName,
  isUsableSrc,
  parseUrlOnHosts,
  parseWrittenUrl,
} from './urls.js'
import { matchUrl } from './widgets.js'

// The parser reads a bare `225w` with no url as that candidate's url, and a proxy 404s on it.
// Jetpack's feed export keeps only the first url, `…768w, 225w, 563w`, while the page has them all.
const descriptorOnlyUrlRegex = /^\d+(?:\.\d+)?[wx]$/i
// The lenient parser can leave a trailing comma on a malformed candidate's url.
const trailingCommaRegex = /,$/

export const parseSrcset = (srcset: string): ReturnType<typeof parseRawSrcset> => {
  return parseRawSrcset(srcset).filter((candidate) => {
    return !descriptorOnlyUrlRegex.test(candidate.url.replace(trailingCommaRegex, ''))
  })
}

// Candidate count before the descriptor-only filter, so a caller can tell whether
// parseSrcset dropped any and rewrite the attribute accordingly.
export const countSrcsetCandidates = (srcset: string): number => {
  return parseRawSrcset(srcset).length
}

// Seeded from the last entry: a density-only list states no width and ascends.
export const widestSrcsetUrl = (srcset: Nullish<string>): string | undefined => {
  const entries = srcset ? parseSrcset(srcset) : []
  const last = entries.at(-1)

  if (!last) {
    return
  }

  const widest = entries.reduce((best, entry) => {
    return (entry.width ?? 0) > (best.width ?? 0) ? entry : best
  }, last)

  return widest.url || undefined
}

// No main, cover, default, wide or full: each turns up as a real content filename.
const sizeKeywordRanks = toMap({
  thumb: 1,
  thumbnail: 1,
  xsmall: 2,
  small: 3,
  medium: 4,
  large: 5,
  xlarge: 6,
  orig: 7,
  original: 7,
  preview: 0, // Dedups but never wins: full-size on some hosts
})
export const sizeKeywordLiterals = [...sizeKeywordRanks.keys()]

const sizeKeywordLeafRegex = new RegExp(
  `^(?:${sizeKeywordLiterals.join('|')})(\\.[a-z0-9]+)?$`,
  'i',
)

type PathTransform = { host?: RegExp; strip: RegExp; replace: string }
const pathTransforms: Array<PathTransform> = [
  // Blogger / Blogspot / Google image hosts: .../{key}/s1600/{file}, /w640-h480/, and
  // the newer =s1600 suffix form.
  {
    host: /(?:\.bp\.blogspot\.com|\.blogspot\.com|\.googleusercontent\.com)$/i,
    strip: /\/(?:s\d{1,4}|w\d{1,4}-h\d{1,4})(?:-[a-z]{1,3})*(?=\/[^/]+$)/i,
    replace: '',
  },
  {
    host: /\.googleusercontent\.com$/i,
    strip: /=(?:s\d{1,4}|w\d{1,4}-h\d{1,4})(?:-[a-z]{1,3})*$/i,
    replace: '',
  },
  // Wix: media/{id}~mv2.{ext}/v1/{transform}/{file}: key on the id before /v1/.
  { host: /wixstatic\.com$/i, strip: /\/v1\/.+$/i, replace: '' },
  // Ghost.
  { strip: /\/content\/images\/size\/w\d+(?:h\d+)?\//i, replace: '/content/images/' },
  // Cloudinary upload.
  // /image/upload/{signature?}/{transforms?}/{file}, the transforms comma-joined.
  {
    strip: /\/image\/upload\/(?:s--[^/]+--\/)?(?:[a-z]{1,3}_[^/,]+(?:,[a-z]{1,3}_[^/,]+)*\/)*/i,
    replace: '/image/upload/',
  },
  // Medium: miro.medium.com/v2/{transforms}/{id}(-{width}).{ext}: key on the bare id.
  { host: /miro\.medium\.com$/i, strip: /\/v2\/(?:[^/]+\/)+/i, replace: '/' },
  { host: /miro\.medium\.com$/i, strip: /(?:-\d{2,4})?\.[a-z]+$/i, replace: '' },
  // Dwell: images.dwell.com/{album}/{id}-{size}/{file}: key on the bare id.
  {
    host: /images\.dwell\.com$/i,
    strip: new RegExp(`(?<=/\\d{6,})-(?:${sizeKeywordLiterals.join('|')})(?=/[^/]+$)`, 'i'),
    replace: '',
  },
]

// phpBB's `download/file.php?id=` and Wikidot's `avatar.php?userid=` name the image in the query.
const scriptExtensionLiterals = ['php', 'aspx', 'ashx', 'axd', 'cgi']

const scriptLeafRegex = new RegExp(`\\.(?:${scriptExtensionLiterals.join('|')})$`, 'i')

// Size and crop parameters an image service varies between renditions of one picture.
const renditionQueryParams = [
  'crop', // Ning
  'cropH', // ABC
  'cropW', // ABC
  'format', // Squarespace, Ning
  'h', // RTS
  'height', // Ning, ABC
  'profile', // Ning
  's', // Gravatar, GitHub avatars
  'w', // Unsplash, RTS
  'width', // Ning, ABC
  'xPos', // ABC
  'yPos', // ABC
]

// A leaf that names no media file is an endpoint, and its query names the picture:
// `docs.google.com/File?id=`, Gmail's `attid=`, `encrypted-tbn0.gstatic.com/images?q=`.
const getIdentityQuery = (url: URL): string => {
  const params = new URLSearchParams(url.search)

  for (const name of [...params.keys()]) {
    if (isAnyOf(name, renditionQueryParams)) {
      params.delete(name)
    }
  }

  const query = params.toString()

  return query ? `?${query}` : ''
}

// A leaf that is only a dimension: `640x360`, `wide__148x84`.
const dimensionLeafRegex = /^(.*__)?\d{1,5}x\d{1,5}(\.[a-z0-9]+)?$/i
// A scaled copy's suffix: `photo-800x450.jpg`, `photo_800x450.jpg`. WordPress writes the hyphen.
const dimensionSuffixRegex = /[-_]\d{1,5}x\d{1,5}(\.[a-z0-9]+)$/i

// A key two renditions of one image share, whatever their size or crop. A proxied copy shares it
// when the caller's matchUrlFn unwraps the proxy. An empty key names no image and equals no other.
export const getImageFingerprint = (rawUrl: string, context?: TransformContext): string => {
  const compared = getUrlHooks(context).matchUrl(rawUrl, context?.baseUrl)

  // With stripScheme the result would not parse, so the scheme goes when the key is built.
  const normalized = normalizeUrl(compared, {
    stripWww: true,
    stripFragment: true,
    collapseSlashes: true,
    normalizeEncoding: true,
    normalizeUnicode: true,
  })

  // biome-ignore lint/plugin/noUrlHookBypass: The matched url, normalized for comparison.
  const parsed = parseUrl(normalized)

  if (!parsed) {
    return normalized
  }

  const fileName = getPathSegments(parsed).at(-1) ?? ''
  const query = isFileName(fileName) ? '' : getIdentityQuery(parsed)

  // Strip a CDN render segment from the path (Blogger /s1600/, Wix /v1/, Cloudinary
  // upload transforms, ...) so renditions of one image collapse before the leaf checks.
  let path = `/${getPathSegments(parsed).join('/')}`

  for (const { host, strip, replace } of pathTransforms) {
    if (host && !host.test(parsed.host)) {
      continue
    }

    path = path.replace(strip, replace)
  }

  const segments = path.split('/').filter(Boolean)

  if (segments.length) {
    const lastIndex = segments.length - 1
    const leaf = segments[lastIndex]

    // Dropping the query here collapses every image a script endpoint serves into one key.
    if (scriptLeafRegex.test(leaf)) {
      return `${parsed.host}/${segments.join('/')}${parsed.search}`
    }

    // The leaf drops need a parent path, or `/large.jpg` and `/small.jpg` collapse into one key.
    if (segments.length > 1 && dimensionLeafRegex.test(leaf)) {
      segments.pop()
    } else if (dimensionSuffixRegex.test(leaf)) {
      segments[lastIndex] = leaf.replace(dimensionSuffixRegex, '$1')
    } else if (segments.length > 1 && sizeKeywordLeafRegex.test(leaf)) {
      segments.pop()
    }
  }

  return `${parsed.host}/${segments.join('/')}${query}`
}

const urlPairRegex = /(?:^|[/_=-])(\d{2,5})x(\d{2,5})(?=[._\-&)?/]|$)/gi
const queryPixelsRegex = /^\d{2,5}\b/

const widthQueryParams = ['w', 'width']
const heightQueryParams = ['h', 'height']

// The first of the names whose value opens with two to five digits, or 0.
const readQueryPixels = (url: URL | undefined, names: Array<string>): number => {
  for (const name of names) {
    const pixels = queryPixelsRegex.exec(getQueryParam(url, name) ?? '')?.[0]

    if (pixels) {
      return Number(pixels)
    }
  }

  return 0
}

// A `data:` src is a lazy placeholder and carries no size.
export const getUrlDimensions = (
  src: Nullish<string>,
): { width: number; height: number } | undefined => {
  if (!src || src.startsWith('data:')) {
    return
  }

  // Explicit w/h query params win. Otherwise the last WxH pair in the path or
  // filename (the rendition size sits after any path digits).
  const url = parseWrittenUrl(src)
  let width = readQueryPixels(url, widthQueryParams)
  let height = readQueryPixels(url, heightQueryParams)

  if (!(width > pixelDimensionLimit && height > pixelDimensionLimit)) {
    const pair = [...src.matchAll(urlPairRegex)].at(-1)
    width = Number(pair?.[1])
    height = Number(pair?.[2])
  }

  if (width > pixelDimensionLimit && height > pixelDimensionLimit) {
    return { width, height }
  }
}

export const getUrlSizeHint = (url: string): number => {
  const dimensions = getUrlDimensions(url)
  if (dimensions) {
    return dimensions.width * dimensions.height
  }

  const queryWidth = readQueryPixels(parseWrittenUrl(url), widthQueryParams)
  if (queryWidth > 0) {
    return queryWidth
  }

  return 0
}

const leafExtensionRegex = /\.[a-z0-9]+$/i

export const getSizeKeywordRank = (url: string): number => {
  const parsed = parseWrittenUrl(url)

  if (!parsed) {
    return 0
  }

  // Mastodon puts the keyword in the directory, not the file name, so every segment is tried.
  for (const segment of [...getPathSegments(parsed)].reverse()) {
    const stem = segment.replace(leafExtensionRegex, '').toLowerCase()
    const rank = sizeKeywordRanks.get(stem)

    if (rank !== undefined) {
      return rank
    }
  }

  return 0
}

// One signal is a tie: the unmeasured url may be the original, and that reading is the caller's.
export const pickLargerImageUrl = (first: string, second: string): string | undefined => {
  const firstHint = getUrlSizeHint(first)
  const secondHint = getUrlSizeHint(second)

  if (firstHint > 0 && secondHint > 0 && firstHint !== secondHint) {
    return firstHint > secondHint ? first : second
  }

  if (firstHint > 0 || secondHint > 0) {
    return
  }

  const firstRank = getSizeKeywordRank(first)
  const secondRank = getSizeKeywordRank(second)

  if (firstRank === 0 || secondRank === 0 || firstRank === secondRank) {
    return
  }

  return firstRank > secondRank ? first : second
}

export type PosterEvidence = 'id' | 'stem' | 'same'

// An id or a file name shorter than this, like a JW Player key or `video`, also turns up inside
// unrelated file names.
const minimumKeyLength = 6

const extensionRegex = /\.[a-z0-9]{2,5}$/i
// A size or a rendition word a file name ends with: `-300x250`, `-poster`, `_std`.
const renditionSuffixRegex =
  /(?:[-_.]?(?:\d{2,4}x\d{0,4}|poster|thumb|thumbnail|preview|still|cover|original|std|hd|sd))+$/
// A bare width, `-1280`, tells two renditions apart only when one name lacks it: on both names it
// is as likely a gallery's sequence number, as in `photo-107` beside `photo-108`.
const widthSuffixRegex = /^[-_]\d{3,4}$/

// A proxy carries the image url percent-encoded in its query, sometimes twice.
const decodeUrl = (url: string): string => {
  let value = url

  for (let depth = 0; depth < 3; depth++) {
    const decoded = decodePercent(value)

    if (decoded === value) {
      break
    }

    value = decoded
  }

  return value
}

// An id names the player only as a whole token: `abc123` is not inside `xabc123y`.
const createIdRegex = (id: string): RegExp => {
  return new RegExp(`(^|[^\\w-])${escapeRegex(id)}([^\\w-]|$)`)
}

// A file name without its extension and rendition suffixes, so `clip-300x250.jpg` and `clip.mp4`
// share `clip` while a gallery's `clip_2.jpg` stays apart.
const getFileStem = (url: URL | undefined): string | undefined => {
  const fileName = decodeUrl(url?.pathname.split('/').at(-1) ?? '')
  const stem = fileName.replace(extensionRegex, '').toLowerCase().replace(renditionSuffixRegex, '')

  return stem || undefined
}

// Text a publishing tool wrote where a description would go, lowercased.
const placeholderTexts = [
  'thumbnail', // Duda
  'main image', // Duda
  'getassetsmediafromrepository', // Newsweek Polska
  'undefined', // A Mastodon client posting an image with no alt text
]

// A single token holding a digit, an underscore or a hyphen: an upload's file name.
const fileNameRegex = /^(?=.*[\d_-])[\w.-]+$/
const nonWordRegex = /[^\p{L}\p{N}]+/gu

const normalizeText = (value: Nullish<string>): string => {
  return collapseWhitespace(value)?.toLowerCase() ?? ''
}

// Whether the text beside an image is a tool's filler, a file name or the post's title.
export const isPlaceholderText = (value: string, context: TransformContext): boolean => {
  const normalized = normalizeText(value)

  return (
    placeholderTexts.includes(normalized) ||
    fileNameRegex.test(value) ||
    imageFileRegex.test(value) ||
    normalized === normalizeText(context.articleTitle)
  )
}

// Whether an alt text or a title says what the image shows. A media library fills an empty one
// from the file name, `com-sona.png` as `Com Sona`.
export const describesImage = (
  value: Nullish<string>,
  src: string,
  context: TransformContext,
): boolean => {
  const text = trimString(value)

  if (!text || isPlaceholderText(text, context)) {
    return false
  }

  const stem = getFileStem(parseMatchedUrl(matchUrl(src, context))) ?? ''

  return text.toLowerCase().replace(nonWordRegex, '') !== stem.replace(nonWordRegex, '')
}

const getFolder = (url: URL | undefined): string | undefined => {
  if (!url) {
    return
  }

  return `${url.host}${url.pathname.slice(0, url.pathname.lastIndexOf('/'))}`
}

// Two stems name one picture when they are equal or one adds only a width, `clip-1280` and `clip`.
const isSameStem = (left: string, right: string): boolean => {
  if (left.length < minimumKeyLength || right.length < minimumKeyLength) {
    return false
  }

  const [longer, shorter] = left.length >= right.length ? [left, right] : [right, left]

  return (
    longer === shorter ||
    (longer.startsWith(shorter) && widthSuffixRegex.test(longer.slice(shorter.length)))
  )
}

// The ids a player names: a placeholder carries data-embed-*, a raw iframe carries src.
const getVideoIds = (video: Element, context?: TransformContext): Array<string> => {
  const ids = new Set<string>()
  const dataId = video.getAttribute('data-embed-id')

  if (dataId) {
    ids.add(dataId)
  }

  for (const attribute of ['data-embed-src', 'data-embed-url', 'src']) {
    const href = video.getAttribute(attribute)
    const id = extractVideoId(parseUrlOnHosts(matchUrl(href, context), youtubeHosts))

    if (id) {
      ids.add(id)
    }
  }

  return [...ids].filter((id) => id.length >= minimumKeyLength)
}

const getVideoFileStems = (video: Element, context?: TransformContext): Array<string> => {
  if (video.localName !== 'video') {
    return []
  }

  const stems: Array<string> = []

  for (const file of [video, ...video.querySelectorAll('source')]) {
    const stem = getFileStem(parseMatchedUrl(matchUrl(file.getAttribute('src'), context)))

    if (stem && stem.length >= minimumKeyLength) {
      stems.push(stem)
    }
  }

  return stems
}

export const getVideoThumbnail = (video: Element): string | undefined => {
  const poster = video.getAttribute('poster')

  if (isUsableSrc(poster)) {
    return poster
  }

  const thumbnail = video.getAttribute('data-embed-thumbnail')

  if (isUsableSrc(thumbnail)) {
    return thumbnail
  }
}

// Whether an image is a player's poster, from urls alone: `id` when the url names the player's id,
// `same` when it is the thumbnail, and `stem` when only the file name matches, the thumbnail's or,
// with no thumbnail, the video file's, as `clip-1280.jpg` beside `clip.jpg` or `clip.mp4`.
export const findPosterEvidence = (
  src: string,
  video: Element,
  context?: TransformContext,
): PosterEvidence | undefined => {
  const decoded = decodeUrl(src)
  const image = parseMatchedUrl(matchUrl(src, context))
  const stem = getFileStem(image) ?? ''

  for (const id of getVideoIds(video, context)) {
    if (createIdRegex(id).exec(decoded)) {
      return 'id'
    }
  }

  const thumbnail = getVideoThumbnail(video)

  if (thumbnail) {
    // A generic name like YouTube's `hqdefault.jpg` repeats across videos, so only a file beside
    // the poster counts by name.
    const poster = parseMatchedUrl(matchUrl(thumbnail, context))
    const isSameName =
      getFolder(image) === getFolder(poster) && isSameStem(stem, getFileStem(poster) ?? '')

    const fingerprint = getImageFingerprint(src, context)
    const isSameImage = fingerprint === getImageFingerprint(thumbnail, context)

    if (isSameImage) {
      return 'same'
    }

    if (isSameName) {
      return 'stem'
    }

    return
  }

  if (getVideoFileStems(video, context).some((videoStem) => isSameStem(stem, videoStem))) {
    return 'stem'
  }
}
