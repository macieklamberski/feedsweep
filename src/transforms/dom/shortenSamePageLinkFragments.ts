import { decodePercent, trimArray } from 'trousse'
import type { DomTransform } from '../../types.js'
import { getUrlHooks, isSamePage } from '../../utils/urls.js'

// The fragments an in-page link can resolve to: element ids plus legacy
// `<a name>` anchors.
const collectFragmentTargets = (document: Document): Set<string> => {
  const targets = new Set<string>()

  for (const element of document.querySelectorAll('[id]')) {
    const id = element.getAttribute('id')

    if (id) {
      targets.add(id)
    }
  }

  for (const element of document.querySelectorAll('a[name]')) {
    const name = element.getAttribute('name')

    if (name) {
      targets.add(name)
    }
  }

  return targets
}

// An in-page anchor absolutised to its own post reads as a cross-page link and navigates away.
export const shortenSamePageLinkFragments: DomTransform = (context) => {
  const { baseUrl, sameSiteUrls = [] } = context
  const hooks = getUrlHooks(context)

  return (document) => {
    // HTML-to-Atom bridges absolutise in-page fragments against the feed page, not the post.
    const selfUrls = trimArray([baseUrl, ...sameSiteUrls], { keep: Boolean })

    if (!selfUrls) {
      return
    }

    // Built on the first link with a fragment, so a post without one never pays for the DOM scan.
    let targetFragments: Set<string> | undefined

    for (const anchor of document.querySelectorAll('a[href]')) {
      const href = hooks.repairUrl(anchor.getAttribute('href'))

      if (!href || href.startsWith('#')) {
        continue
      }

      const hashIndex = href.indexOf('#')

      if (hashIndex === -1) {
        continue
      }

      if (targetFragments === undefined) {
        targetFragments = collectFragmentTargets(document)
      }

      const fragment = href.slice(hashIndex + 1)

      // A comment or another part of the page can be missing here, and only the full link opens it.
      if (!targetFragments.has(fragment) && !targetFragments.has(decodePercent(fragment))) {
        continue
      }

      if (selfUrls.some((url) => isSamePage(href, url, hooks))) {
        anchor.setAttribute('href', `#${fragment}`)
      }
    }
  }
}
