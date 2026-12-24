import { composeUrlHooks } from 'trousse'
import { defaultContext } from './defaults/context.js'
import {
  defaultAllDomTransforms,
  defaultHighlightFn,
  defaultStandardDomTransforms,
  defaultStringTransforms,
} from './defaults/transforms.js'
import type { TidyContentOptions, TransformContext } from './types.js'
import { applyDomTransforms, applyStringTransforms } from './utils/transforms.js'

export const tidyContent = async (html: string, options: TidyContentOptions): Promise<string> => {
  const context: TransformContext = {
    ...defaultContext,
    // A caller can name its page as `example.com/post`.
    baseUrl: composeUrlHooks(options).resolveTypedUrl(options.baseUrl),
    sameSiteUrls: options.sameSiteUrls,
    feedImageUrls: options.feedImageUrls,
    enclosures: options.enclosures,
    resolveUrlFn: options.resolveUrlFn,
    cleanUrlFn: options.cleanUrlFn,
    matchUrlFn: options.matchUrlFn,
    assetProxyFn: options.assetProxyFn,
    isSafeUrlFn: options.isSafeUrlFn,
    enrichEmbedFn: options.enrichEmbedFn,
    enrichCiteFn: options.enrichCiteFn,
    parseDateFn: options.parseDateFn,
    highlightFn: options.highlightFn ?? defaultHighlightFn,
    articleTitle: options.articleTitle,
  }

  const stringFns = options.stringTransforms ?? defaultStringTransforms
  const domFns =
    options.domTransforms ??
    (options.heuristics ? defaultAllDomTransforms : defaultStandardDomTransforms)

  const afterString = await applyStringTransforms(
    html,
    stringFns.map((transform) => transform(context)),
  )

  const document = await options.parseHtmlFn(afterString)
  const afterDom = await applyDomTransforms(
    document,
    domFns.map((transform) => transform(context)),
  )

  return afterDom
}
