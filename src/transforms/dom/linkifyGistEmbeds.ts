import { encodePathSegment } from 'trousse'
import type { DomTransform, TransformContext } from '../../types.js'
import { attr, isElement, isSkippable, isText } from '../../utils/dom.js'
import { absoluteUrlRegex, parseUrlOnHosts } from '../../utils/urls.js'
import { createLink, matchUrl } from '../../utils/widgets.js'

const hosts = ['gist.github.com']

const gistScriptRegex = /gist\.github\.com\/(?:(?<user>[^/?"]+)\/)?(?<id>[^/?"#]+)\.js/i
const jsonSuffixRegex = /\.json$/i
const gistIdRegex = /^(?:\d+|[0-9a-f]{20}|[0-9a-f]{32})$/i
const combiningMarkRegex = /[\u0300-\u036f]/g // Combining diacritical marks
const fileAnchorSeparatorRegex = /[^a-z0-9_]+/g
const edgeDashRegex = /^-+|-+$/g

const gistMountSelectors = [
  'div.gistLoad[data-id]', // gist-Blogger
  'code[data-gist-id]', // gist-embed
  'div[data-gist-id]', // gist-embed
  'div[data-gist]', // gist-oembed, Laravel Playground, Stargazer, others
]

const gistMountSelector = gistMountSelectors.join(', ')

const gistCarrierSelector = [
  'script[src*="gist.github.com" i]',
  'amp-gist[data-gistid]',
  ...gistMountSelectors,
].join(', ')

// An attribute names the gist decoded, as an id or an `{owner}/{id}` path, and each of its
// segments goes into the link as one.
const encodeGistPath = (value: string): string => {
  return value.split('/').map(encodePathSegment).join('/')
}

const readGistPath = (element: Element, context: TransformContext): string | undefined => {
  // <amp-gist> names the gist by id alone, with no owner. `gist.github.com/{id}` redirects to
  // the owned URL, so the bare id makes the same link the script form does.
  if (element.localName === 'amp-gist') {
    return encodeGistPath(element.getAttribute('data-gistid') ?? '')
  }

  if (element.matches(gistMountSelector)) {
    const value = attr(element, 'data-gist-id') ?? attr(element, 'data-id')

    if (value) {
      return encodeGistPath(value)
    }

    // gist-oembed writes the path of the gist's .json endpoint.
    const gist = attr(element, 'data-gist')?.replace(jsonSuffixRegex, '')

    if (!gist || absoluteUrlRegex.test(gist)) {
      return
    }

    // Loaders that are not about gists write `data-gist` too, such as TweaksWP's post slug.
    const id = gist.split('/').at(-1) ?? ''

    if (!gistIdRegex.test(id)) {
      return
    }

    return encodeGistPath(gist)
  }

  const url = parseUrlOnHosts(matchUrl(attr(element, 'src'), context), hosts)
  const script = gistScriptRegex.exec(url?.href ?? '')?.groups

  if (!script) {
    return
  }

  return script.user ? `${script.user}/${script.id}` : script.id
}

// GitHub's anchor for one file on the gist page, such as `#file-reduce-kt` for `reduce.kt`.
const composeFileAnchor = (name: string): string => {
  const slug = name
    .normalize('NFKD')
    .replace(combiningMarkRegex, '')
    .toLowerCase()
    .replace(fileAnchorSeparatorRegex, '-')
    .replace(edgeDashRegex, '')

  return `#file-${slug}`
}

// The loader overwrites its mount, which holds a placeholder such as "Loading ....". Anything more
// is kept: a <pre> fallback with the code, a gist <script> of its own, or the rest of the post
// swallowed by a mount the feed left unclosed.
const isPlaceholderMount = (element: Element, context: TransformContext): boolean => {
  let hasTextRun = false

  for (const node of element.childNodes) {
    if (isSkippable(node)) {
      continue
    }

    if (isElement(node) && node.localName === 'script' && !readGistPath(node, context)) {
      continue
    }

    if (isText(node) && !hasTextRun) {
      hasTextRun = true
      continue
    }

    return false
  }

  return true
}

// A Gist embeds as a gist.github.com <script>, an <amp-gist>, or the mount a gist loader
// fills: gist-Blogger's `div.gistLoad[data-id]`, gist-embed's `[data-gist-id]` and the
// `div[data-gist]` other loaders write. None renders without JS. A bare id makes a working
// link, since gist.github.com/{id} redirects to the owner.
export const linkifyGistEmbeds: DomTransform = (context) => (document) => {
  for (const element of document.querySelectorAll(gistCarrierSelector)) {
    if (element.matches(gistMountSelector) && !isPlaceholderMount(element, context)) {
      continue
    }

    const path = readGistPath(element, context)

    if (!path) {
      continue
    }

    const file = attr(element, 'data-gist-file') ?? attr(element, 'data-file')
    const anchor = file ? composeFileAnchor(file) : ''
    const url = `https://gist.github.com/${path}${anchor}`

    element.replaceWith(createLink(document, url))
  }
}
