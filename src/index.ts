import { composeUrlHooks } from 'trousse'
import { defaultContext } from './defaults/context.js'
import {
  defaultAllDomTransforms,
  defaultHighlightFn,
  defaultStandardDomTransforms,
  defaultStringTransforms,
} from './defaults.js'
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

/** @deprecated Use `tidyContent`. Removed in 3.0.0. */
export const transformContent = tidyContent

export {
  defaultAllDomTransforms,
  defaultEmbedRenderHints,
  defaultFieldCleaners,
  defaultHighlightFn,
  defaultStandardDomTransforms,
  defaultStringTransforms,
  heuristicDomTransforms,
} from './defaults.js'
export { hljsHighlightFn } from './highlighters/hljs.js'
export { assignVideoPosters } from './transforms/dom/assignVideoPosters.js'
export { canonicalizeAlignment } from './transforms/dom/canonicalizeAlignment.js'
export { cleanAnchorUrls } from './transforms/dom/cleanAnchorUrls.js'
export { convertAmpNativeElements } from './transforms/dom/convertAmpNativeElements.js'
export { convertAsciinemaEmbeds } from './transforms/dom/convertAsciinemaEmbeds.js'
export { convertBloggerCaptionTables } from './transforms/dom/convertBloggerCaptionTables.js'
export { convertBreaksToParagraphs } from './transforms/dom/convertBreaksToParagraphs.js'
export { convertCiteCards } from './transforms/dom/convertCiteCards.js'
export { convertDatawrapperEmbeds } from './transforms/dom/convertDatawrapperEmbeds.js'
export { convertEmojis } from './transforms/dom/convertEmojis.js'
export { convertGiphyEmbeds } from './transforms/dom/convertGiphyEmbeds.js'
export { convertLazyImageContainers } from './transforms/dom/convertLazyImageContainers.js'
export { convertNoteEmbeds } from './transforms/dom/convertNoteEmbeds.js'
export { convertParkedMediaContainers } from './transforms/dom/convertParkedMediaContainers.js'
export { convertSmartframeEmbeds } from './transforms/dom/convertSmartframeEmbeds.js'
export { convertTradingEconomicsEmbeds } from './transforms/dom/convertTradingEconomicsEmbeds.js'
export { convertUcozSpoilerButtons } from './transforms/dom/convertUcozSpoilerButtons.js'
export { convertWidgets } from './transforms/dom/convertWidgets.js'
export { decodeDoubleEncodedTags } from './transforms/dom/decodeDoubleEncodedTags.js'
export { demoteHeadings } from './transforms/dom/demoteHeadings.js'
export { enrichCitePlaceholders } from './transforms/dom/enrichCitePlaceholders.js'
export { enrichEmbedPlaceholders } from './transforms/dom/enrichEmbedPlaceholders.js'
export { fixDropboxMediaUrls } from './transforms/dom/fixDropboxMediaUrls.js'
export { fixLazyAudios } from './transforms/dom/fixLazyAudios.js'
export { fixLazyIframes } from './transforms/dom/fixLazyIframes.js'
export { fixLazyImages } from './transforms/dom/fixLazyImages.js'
export { fixLazyVideos } from './transforms/dom/fixLazyVideos.js'
export { fixSubstackImageLinks } from './transforms/dom/fixSubstackImageLinks.js'
export { fixSubstackMentions } from './transforms/dom/fixSubstackMentions.js'
export { flattenPictureElements } from './transforms/dom/flattenPictureElements.js'
export { detectLanguage, highlightCode } from './transforms/dom/highlightCode.js'
export { hoistBlocksFromParagraphs } from './transforms/dom/hoistBlocksFromParagraphs.js'
export { hoistFigcaptionFromAnchor } from './transforms/dom/hoistFigcaptionFromAnchor.js'
export { injectEnclosures } from './transforms/dom/injectEnclosures.js'
export { linkifyGistEmbeds } from './transforms/dom/linkifyGistEmbeds.js'
export { linkifyPaypalDonateForms } from './transforms/dom/linkifyPaypalDonateForms.js'
export { linkifyPodomaticPlaylists } from './transforms/dom/linkifyPodomaticPlaylists.js'
export { linkifyUrls } from './transforms/dom/linkifyUrls.js'
export { markTimestamps, parseTimestampSeconds } from './transforms/dom/markTimestamps.js'
export { mergeConsecutiveOneLinerPres } from './transforms/dom/mergeConsecutiveOneLinerPres.js'
export { mergeFragmentedLists } from './transforms/dom/mergeFragmentedLists.js'
export { mergeWrappedCaptionText } from './transforms/dom/mergeWrappedCaptionText.js'
export { neutralizeUnsafeUrls } from './transforms/dom/neutralizeUnsafeUrls.js'
export { normalizeAnchoredHeadings } from './transforms/dom/normalizeAnchoredHeadings.js'
export { proxyAssetUrls } from './transforms/dom/proxyAssetUrls.js'
export { rebuildDeferredIframes } from './transforms/dom/rebuildDeferredIframes.js'
export { rebuildDocumentcloudEmbeds } from './transforms/dom/rebuildDocumentcloudEmbeds.js'
export { rebuildElementorVideoEmbeds } from './transforms/dom/rebuildElementorVideoEmbeds.js'
export { rebuildEmbedlyEmbeds } from './transforms/dom/rebuildEmbedlyEmbeds.js'
export { rebuildEmbedPlusEmbeds } from './transforms/dom/rebuildEmbedPlusEmbeds.js'
export { rebuildEmbedPrivacyLinks } from './transforms/dom/rebuildEmbedPrivacyLinks.js'
export { rebuildEmbettyVideoEmbeds } from './transforms/dom/rebuildEmbettyVideoEmbeds.js'
export { rebuildExternalVideoEmbeds } from './transforms/dom/rebuildExternalVideoEmbeds.js'
export { rebuildGettyImagesEmbeds } from './transforms/dom/rebuildGettyImagesEmbeds.js'
export { rebuildGofundmeEmbeds } from './transforms/dom/rebuildGofundmeEmbeds.js'
export { rebuildIframelyEmbeds } from './transforms/dom/rebuildIframelyEmbeds.js'
export { rebuildJsfiddleEmbeds } from './transforms/dom/rebuildJsfiddleEmbeds.js'
export { rebuildLazyLoadForVideos } from './transforms/dom/rebuildLazyLoadForVideos.js'
export { rebuildLazyYtEmbeds } from './transforms/dom/rebuildLazyYtEmbeds.js'
export { rebuildLiteVideoEmbeds } from './transforms/dom/rebuildLiteVideoEmbeds.js'
export { rebuildLyteEmbeds } from './transforms/dom/rebuildLyteEmbeds.js'
export { rebuildPublicalbumGalleries } from './transforms/dom/rebuildPublicalbumGalleries.js'
export { rebuildRocketYoutubePreviews } from './transforms/dom/rebuildRocketYoutubePreviews.js'
export { rebuildVideoJsEmbeds } from './transforms/dom/rebuildVideoJsEmbeds.js'
export { rebuildVokiEmbeds } from './transforms/dom/rebuildVokiEmbeds.js'
export { rebuildWistiaEmbeds } from './transforms/dom/rebuildWistiaEmbeds.js'
export { rebuildWmakerEmbeds } from './transforms/dom/rebuildWmakerEmbeds.js'
export { rebuildWordpressEmbeds } from './transforms/dom/rebuildWordpressEmbeds.js'
export { removeTrackingPixels } from './transforms/dom/removeTrackingPixels.js'
export { replacePreLineBreaks } from './transforms/dom/replacePreLineBreaks.js'
export { resolveMediaDimensions } from './transforms/dom/resolveMediaDimensions.js'
export { resolveRelativeUrls } from './transforms/dom/resolveRelativeUrls.js'
export { shortenSamePageLinkFragments } from './transforms/dom/shortenSamePageLinkFragments.js'
export { stripBoundaryBreaks } from './transforms/dom/stripBoundaryBreaks.js'
export { stripComments } from './transforms/dom/stripComments.js'
export { stripDeadAnchors } from './transforms/dom/stripDeadAnchors.js'
export { stripDuplicateEnclosures } from './transforms/dom/stripDuplicateEnclosures.js'
export { stripDuplicateLeadingImages } from './transforms/dom/stripDuplicateLeadingImages.js'
export { stripDuplicateRules } from './transforms/dom/stripDuplicateRules.js'
export { stripDuplicateTitleHeading } from './transforms/dom/stripDuplicateTitleHeading.js'
export { stripEmptyTags } from './transforms/dom/stripEmptyTags.js'
export { stripHiddenElements } from './transforms/dom/stripHiddenElements.js'
export { stripInterBlockBreaks } from './transforms/dom/stripInterBlockBreaks.js'
export { stripLeadingIndentation } from './transforms/dom/stripLeadingIndentation.js'
export { stripMarkdownEscapeBackslashes } from './transforms/dom/stripMarkdownEscapeBackslashes.js'
export { stripNonContentElements } from './transforms/dom/stripNonContentElements.js'
export { stripWordBreaks } from './transforms/dom/stripWordBreaks.js'
export { stripWordpressEmbedFrames } from './transforms/dom/stripWordpressEmbedFrames.js'
export { surfaceNoscriptEmbeds } from './transforms/dom/surfaceNoscriptEmbeds.js'
export { surfaceParkedMarkup } from './transforms/dom/surfaceParkedMarkup.js'
export { surfaceTemplateEmbeds } from './transforms/dom/surfaceTemplateEmbeds.js'
export { trimPreWhitespace } from './transforms/dom/trimPreWhitespace.js'
export { unwrapDoublyNestedLists } from './transforms/dom/unwrapDoublyNestedLists.js'
export { unwrapHeadingBold } from './transforms/dom/unwrapHeadingBold.js'
export { unwrapNestedCodeWrappers } from './transforms/dom/unwrapNestedCodeWrappers.js'
export { unwrapWpcomWidgetFrames } from './transforms/dom/unwrapWpcomWidgetFrames.js'
export { unwrapWrappers } from './transforms/dom/unwrapWrappers.js'
export { wrapBareInlineInParagraphs } from './transforms/dom/wrapBareInlineInParagraphs.js'
export { wrapCargoGalleryImages } from './transforms/dom/wrapCargoGalleryImages.js'
export { wrapOrphanFigcaptions } from './transforms/dom/wrapOrphanFigcaptions.js'
export { wrapTablesForScroll } from './transforms/dom/wrapTablesForScroll.js'
export { paragraphizePlainText } from './transforms/string/paragraphizePlainText.js'
export { stripControlChars } from './transforms/string/stripControlChars.js'
export { stripOversizedBase64Sources } from './transforms/string/stripOversizedBase64Sources.js'
export { unwrapCdataComments } from './transforms/string/unwrapCdataComments.js'
export { unwrapCdataMarkers } from './transforms/string/unwrapCdataMarkers.js'
export type {
  AssetProxyFn,
  AssetType,
  CiteKind,
  CiteRef,
  CiteResolver,
  CiteResolverResult,
  CleanUrlFn,
  Companions,
  DomTransform,
  EmbedRef,
  EmbedRenderHint,
  EmbedResolver,
  EmbedResolverResult,
  EmojiResolver,
  EmojiResolverResult,
  Enclosure,
  EnclosureThumbnail,
  EnrichCiteFn,
  EnrichEmbedFn,
  FieldCleaner,
  HighlightFn,
  IsSafeUrlFn,
  MatchUrlFn,
  MediaResolver,
  MediaResolverResult,
  ParseDateFn,
  ParseHtmlFn,
  ResolveEmbed,
  ResolveUrlFn,
  ScopedAttribute,
  StringTransform,
  TidyContentOptions,
  TransformContentOptions,
  TransformContext,
  UrlPattern,
  UrlRole,
  WidgetResolver,
  WidgetResolverResult,
} from './types.js'
export type { GeneratedWrapperType } from './utils/dom.js'
export { generatedWrapperTypes, parsePixelSize } from './utils/dom.js'
export { applyDomTransforms, applyStringTransforms } from './utils/transforms.js'
export {
  createCitePlaceholder,
  createEmbedPlaceholder,
  createMarkupEmbedResolver,
  createPlaceholder,
  createUrlEmbedResolver,
  normalizeCiteFields,
  normalizeEmbedFields,
  updateCitePlaceholder,
  updateEmbedPlaceholder,
  updatePlaceholder,
} from './utils/widgets.js'
