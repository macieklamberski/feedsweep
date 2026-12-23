import {
  composeQuery,
  encodePathSegment,
  getAnyOf,
  getPathSegments,
  getQueryParam,
  isAnyOf,
  isHostOf,
  trimObject,
} from 'trousse'
import type {
  EmbedResolverResult,
  FieldCleaner,
  ResolveUrlEmbed,
  TransformContext,
} from '../types.js'
import { attr, text } from '../utils/dom.js'
import { alphanumericRegex, isFileName, parseUrlOnHosts, uuidRegex } from '../utils/urls.js'
import { createMarkupEmbedResolver, createUrlEmbedResolver, matchUrl } from '../utils/widgets.js'

const provider = 'codepen'

// Listed exactly, not by subdomain: blog.codepen.io and cdpn.io name no pen, and www.codepen.io
// redirects every path to the site root.
const hosts = ['codepen.io']

const leadingAtRegex = /^@/

// Segments CodePen owns in the position a username sits in. `cpe` is the 2.0 editor's own path
// and the prefill endpoint lives under it, so `cpe/embed/prefill` has the exact shape of a pen
// url while naming no pen.
const reservedOwnerSegments = ['collection', 'cpe', 'spark']

// What CodePen's share dialog writes in place of an author who asked not to be named, and what
// the resolver falls back to when the markup names nobody. The player ignores this segment, and
// the pen page redirects it to the real owner, so it only has to be a syntactically valid username.
const anonymousUser = 'anon'

// Handles that name nobody. CodePen serves a pen under any word in the username position and
// redirects its page to the real owner, so a route word there says nothing about who wrote it.
const ownerlessUsers = [anonymousUser, 'api', 'pen', 'project']

const sizes = {
  // CodePen's snippet ships `data-height="300"` and calls every attribute but slug and user
  // optional.
  pen: { height: 300 },
}

type CodepenTarget = {
  kind: 'pen' | 'embed'
  // Absent when the url or the markup names no author. Only a private pen's page needs it: the
  // page redirects any other word here to the real owner, but drops the token segment on the way.
  user?: string
  // How the owner is addressed in a public url: `team/{name}` for a team, `{name}` for a person.
  // The player does not care, but the pen's page does.
  ownerPath?: string
  // The username segment of a player url as written, route words such as `api` included. The
  // player serves the pen under any word there.
  playerOwner?: string
  // What opens a private pen: the share dialog's `key`, or the token the loader appends to the
  // slug as a path segment. Without either the placeholder would link to a pen the reader
  // cannot see.
  key?: string
  token?: string
  // A block from the 2.0 editor, whose player the loader builds under `/editor/`.
  isEditor?: boolean
  slug: string
}

const penKinds: Array<CodepenTarget['kind']> = ['pen', 'embed']

const readUser = (value: string | undefined): string | undefined => {
  // The share dialog writes the handle with its `@`, while the url path carries both spellings.
  const name = value?.trim().replace(leadingAtRegex, '')

  if (!name || isAnyOf(name, ownerlessUsers)) {
    return
  }

  return name
}

const parseTarget = (value: URL | undefined): CodepenTarget | undefined => {
  const parsed = parseUrlOnHosts(value, hosts, isHostOf)

  if (!parsed) {
    return
  }

  const allSegments = getPathSegments(parsed)
  // The 2.0 editor's pens sit one segment deeper, under `editor/`.
  const [editorOrUser] = allSegments
  const isEditor = isAnyOf(editorOrUser, 'editor')
  const segments = isEditor ? allSegments.slice(1) : allSegments
  // A team's pens sit one segment deeper, under `team/{name}/`.
  const [teamOrUser] = segments
  const isTeam = isAnyOf(teamOrUser, 'team')
  const [rawUser, route, ...rest] = isTeam ? segments.slice(1) : segments
  const kind = getAnyOf(route, penKinds)

  if (!rawUser || isAnyOf(rawUser, reservedOwnerSegments)) {
    return
  }

  if (!kind) {
    return
  }

  // `embed/preview/{slug}` is the deferred-loading player, the same pen behind one more segment.
  const [slug, pathToken] = kind === 'embed' && isAnyOf(rest[0], 'preview') ? rest.slice(1) : rest

  // CodePen serves assets on its own host, so a file name is an enclosure.
  if (!slug || isFileName(slug)) {
    return
  }

  const user = readUser(rawUser)
  const queryToken = getQueryParam(parsed, 'token')
  // A query token comes out decoded, and it goes into a path beside the raw path spelling.
  const token = pathToken ?? (queryToken ? encodePathSegment(queryToken) : undefined)

  return {
    kind,
    slug,
    user,
    ownerPath: user && (isTeam ? `team/${user}` : user),
    playerOwner: isTeam ? `team/${rawUser}` : rawUser,
    key: getQueryParam(parsed, 'key'),
    token,
    isEditor,
  }
}

// The key opens a private pen, so it travels with the player and the page alike.
const composePenQuery = (target: CodepenTarget): string => {
  return composeQuery(trimObject({ key: target.key }, { keep: Boolean }))
}

const composeThumbnail = (target: CodepenTarget): string => {
  // `shots.codepen.io` serves four widths, 512 through 1280, and answers 200 with a picture of
  // CodePen's own 404 page once a pen is gone or private.
  // The slug alone selects the render, so an author-less embed still carries a thumbnail.
  return `https://shots.codepen.io/${target.user ?? anonymousUser}/pen/${target.slug}-512.jpg`
}

const composeEmbed = (
  target: CodepenTarget,
  extra: Partial<EmbedResolverResult> = {},
): EmbedResolverResult => {
  // The share dialog spells a team's pen under `team/{name}/`, and the player serves it there.
  const owner = target.playerOwner ?? target.ownerPath ?? anonymousUser
  const slugPath = target.token ? `${target.slug}/${target.token}` : target.slug
  const playerPath = target.isEditor ? `editor/${owner}` : owner
  let pageOwner = target.ownerPath

  // The page redirects to the real owner and keeps the query, but drops a token segment. A key
  // pen stays out too: no private pen was at hand to see its redirect.
  if (!pageOwner && !target.token && !target.key) {
    pageOwner = anonymousUser
  }

  return {
    provider,
    id: target.slug,
    src: `https://codepen.io/${playerPath}/embed/${slugPath}${composePenQuery(target)}`,
    ...(pageOwner && {
      url: `https://codepen.io/${pageOwner}/pen/${slugPath}${composePenQuery(target)}`,
    }),
    // `shots.codepen.io` answers its 404 picture for a pen the 2.0 editor slugs with a uuid, and
    // a blank white one for a pen moved to that editor.
    ...(!target.isEditor &&
      !uuidRegex.test(target.slug) && { thumbnail: composeThumbnail(target) }),
    ...sizes.pen,
    ...(target.user && { author: `@${target.user}` }),
    ...extra,
  }
}

// `data-slug-hash` is what the dialog writes today and `data-href` what it wrote before, holding
// the pen's whole url. A prefill block carries neither.
const readPenReference = (
  element: Element,
  context: TransformContext,
): CodepenTarget | undefined => {
  const slug = attr(element, 'data-slug-hash')

  if (slug) {
    // The attribute comes out decoded, and the slug goes into a path.
    return { kind: 'embed', slug: encodePathSegment(slug) }
  }

  const href = attr(element, 'data-href')

  if (!href) {
    return
  }

  // Slugs come in three lengths: 5 on pens from around 2012, 7 since, and 32 hex on CodePen's own.
  // Pens saved in the 2.0 editor take a uuid instead.
  const isSlug = alphanumericRegex.test(href)

  return (
    parseTarget(parseUrlOnHosts(matchUrl(href, context), hosts, isHostOf)) ??
    (isSlug ? { kind: 'embed', slug: href } : undefined)
  )
}

const readWidget = (
  element: Element,
  context: TransformContext,
): EmbedResolverResult | undefined => {
  const reference = readPenReference(element, context)

  if (!reference) {
    return
  }

  const { slug, key } = reference
  // The loader appends the block's token to the slug of the player it builds, so a private pen
  // embedded this way names its token here, not in a url.
  const declaredToken = attr(element, 'data-token')
  // The block's attributes come out decoded, and the token and the user go into a path.
  const token = declaredToken ? encodePathSegment(declaredToken) : reference.token
  let user = reference.user
  let ownerPath = reference.ownerPath
  let linkedTitle: string | undefined

  // The loader follows the sentence's own link, whose text is the pen's name in an intact snippet.
  for (const anchor of element.querySelectorAll('a[href]')) {
    const href = attr(anchor, 'href')
    const link = parseUrlOnHosts(matchUrl(href, context), hosts, isHostOf)
    const target = parseTarget(link)

    if (target?.kind !== 'pen' || target.slug !== slug) {
      continue
    }

    if (user === undefined) {
      user = target.user
    }

    if (ownerPath === undefined) {
      ownerPath = target.ownerPath
    }

    if (linkedTitle === undefined) {
      linkedTitle = text(anchor)
    }
  }

  // After the link: `data-user` goes stale when a block is copied and the two disagree.
  // `data-user` names a person and has no way to say team.
  const declaredUser = readUser(attr(element, 'data-user'))

  if (!user && declaredUser) {
    user = encodePathSegment(declaredUser)
  }

  if (ownerPath === undefined) {
    ownerPath = user
  }

  const title = attr(element, 'data-pen-title') ?? linkedTitle
  const isEditor = attr(element, 'data-version') === '2'

  return composeEmbed({ kind: 'embed', user, ownerPath, key, token, slug, isEditor }, { title })
}

// CodePen's "See the Pen" paragraph, which only the ei.js loader feeds strip turns into a pen.
// One ei.js script serves every pen in a post and often sits far below them.
export const codepenWidgetEmbedResolver = createMarkupEmbedResolver(
  [
    'p.codepen[data-slug-hash]',
    'p.codepen[data-href]',
    'div.codepen[data-slug-hash]',
    'div.codepen[data-href]',
  ].join(', '),
  readWidget,
)

export const codepenResolveEmbed: ResolveUrlEmbed = (url, element) => {
  const target = parseTarget(url)

  if (target?.kind !== 'embed') {
    return
  }

  return composeEmbed(target, { title: attr(element, 'title') })
}

// CodePen's player iframe, written by hand or left behind by a CMS that ran ei.js on export.
export const codepenIframeEmbedResolver = createUrlEmbedResolver(hosts, codepenResolveEmbed)

export const codepenFieldCleaners: Array<FieldCleaner> = [
  { provider, field: 'title', drop: /^codepen (?:embed|by)\b.*$/ },
  { provider, field: 'title', drop: 'CodePen' },
  { provider, field: 'title', drop: 'Untitled' },
  { provider, field: 'title', drop: 'View on CodePen' },
]
