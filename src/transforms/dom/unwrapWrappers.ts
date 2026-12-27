import type { DomTransform } from '../../types.js'
import { isGeneratedWrapper, isNonWhitespaceText } from '../../utils/dom.js'

const wrapperSelectors = [
  'div',
  'article',
  'section',
  'main',
  'header',
  'footer',
  // An oEmbed block whose provider call failed leaves a figure holding nothing but the bare url.
  // jsdom rejects a `:has` nested in another `:has`, so each clause stands on its own.
  'figure:has(a):not(:has(* ~ *)):not(:has(a *)):not(:has([data-embed-provider], [data-cite-provider]))',
  // Tumblr's `tmblr-embed` and Gutenberg's `wp-block-embed` figures hold only the placeholder.
  'figure:has(> [data-embed-provider], > [data-cite-provider])',
]

// Dissolving a wrapper exposes new matches, and the bound stops a match nothing can remove.
const maxUnwrapPasses = 10

const wrapperSelector = wrapperSelectors.join(', ')

// Collects the ids that in-page anchors (`<a href="#id">`) point at, so wrappers
// that are those anchors' scroll targets (e.g. a `<div class="footnote-definition"
// id="1">`) are not dissolved along with their id.
const collectReferencedFragments = (document: Document): Set<string> => {
  const fragments = new Set<string>()

  for (const anchor of document.querySelectorAll('a[href^="#"]')) {
    const href = anchor.getAttribute('href')

    if (href && href.length > 1) {
      fragments.add(href.slice(1))
    }
  }

  return fragments
}

const textAttributes = ['dir', 'lang']

// False when bare text sits directly in the wrapper, which cannot carry the attributes itself.
const carryTextAttributes = (element: Element): boolean => {
  const attributes = textAttributes.filter((name) => element.hasAttribute(name))

  if (attributes.length === 0) {
    return true
  }

  for (let node = element.firstChild; node; node = node.nextSibling) {
    if (isNonWhitespaceText(node)) {
      return false
    }
  }

  for (const child of element.children) {
    for (const name of attributes) {
      if (!child.hasAttribute(name)) {
        child.setAttribute(name, element.getAttribute(name) ?? '')
      }
    }
  }

  return true
}

// Purely presentational containers around content, which add nesting a reader cannot style.
export const unwrapWrappers: DomTransform = () => {
  return (document) => {
    const referencedFragments = collectReferencedFragments(document)

    for (let pass = 0; pass < maxUnwrapPasses; pass++) {
      const candidates = document.body.querySelectorAll(wrapperSelector)
      let unwrapped = 0

      for (let i = 0, n = candidates.length; i < n; i++) {
        const element = candidates[i]
        const parent = element.parentNode

        if (!parent) {
          continue
        }

        if (isGeneratedWrapper(element)) {
          continue
        }

        // A figure holding more than the placeholder groups content.
        if (element.localName === 'figure' && element.children.length > 1) {
          continue
        }

        const id = element.getAttribute('id')

        // Dissolving a fragment link's target drops its id and breaks the link.
        if (id && referencedFragments.has(id)) {
          continue
        }

        // Direction and language apply to the wrapper's text, so each child inherits them.
        if (!carryTextAttributes(element)) {
          continue
        }

        while (element.firstChild) {
          parent.insertBefore(element.firstChild, element)
        }

        element.remove()
        unwrapped++
      }

      if (unwrapped === 0) {
        return
      }
    }
  }
}
