import { composeUrlHooks } from 'trousse'
import type { CiteRef, DomTransform } from '../../types.js'
import { attr } from '../../utils/dom.js'
import {
  createPlaceholderEnricher,
  prepareCiteMetadata,
  updateCitePlaceholder,
} from '../../utils/widgets.js'

// A cite placeholder carrying only the provider and url the feed markup gave it.
export const enrichCitePlaceholders: DomTransform = (context) => {
  const { enrichCiteFn, baseUrl } = context
  const { resolveUrl } = composeUrlHooks(context)

  if (!enrichCiteFn) {
    return () => {}
  }

  return createPlaceholderEnricher(
    '[data-cite-provider]',
    (element): CiteRef | undefined => {
      // The enricher fetches the url, so a url the resolver refuses is never handed over.
      const url = resolveUrl(attr(element, 'data-cite-url'), baseUrl)

      if (!url) {
        return
      }

      return {
        provider: element.getAttribute('data-cite-provider') ?? '',
        url,
      }
    },
    enrichCiteFn,
    // The payload's urls arrive from the platform API unresolved and uncleaned.
    (element, data) => {
      updateCitePlaceholder(element, prepareCiteMetadata(data, context))
    },
  )
}
