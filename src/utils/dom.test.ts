import { describe, expect, it } from 'bun:test'
import { describeForEachParser, html, queryElement } from '../tests.js'
import type { ScopedAttribute } from '../types.js'
import {
  attr,
  batchSelectors,
  collectParagraphs,
  find,
  findConfigScript,
  findNextContentSibling,
  flashVar,
  flashVars,
  formatRatio,
  getElementDimensions,
  getStylePairRatio,
  getWrapperRatio,
  hasAncestorWithTagName,
  hasText,
  hasZeroOpacity,
  isElementHidden,
  isEmptyElement,
  isInScope,
  isPercentageSized,
  keepIfMatches,
  paramValue,
  parseFlashVars,
  parsePixelSize,
  parseRatio,
  removeWithEmptyWrappers,
  setInnerHtml,
  text,
  textNode,
  walkElements,
} from './dom.js'

describeForEachParser('isPercentageSized', (parseHtml) => {
  it('should read a percentage pair the style states', () => {
    const document = parseHtml('<iframe style="width: 100%; height: 100%;"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(true)
  })

  it('should read a percentage pair the attributes state', () => {
    const document = parseHtml(html`
      <iframe
        width="100%"
        height="100%"
      ></iframe>
    `)
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(true)
  })

  it('should read a fractional percentage pair', () => {
    const document = parseHtml('<iframe style="width: 33.3%; height: 66.6%;"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(true)
  })

  it('should refuse a percentage width beside a pixel height', () => {
    const document = parseHtml(html`
      <iframe
        width="100%"
        height="880"
      ></iframe>
    `)
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(false)
  })

  it('should refuse a percentage width beside a pixel height the style states', () => {
    const document = parseHtml('<iframe style="width: 100%; height: 400px;"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(false)
  })

  it('should refuse a pixel pair', () => {
    const document = parseHtml(html`
      <iframe
        width="560"
        height="315"
      ></iframe>
    `)
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(false)
  })

  it('should refuse an element stating no dimensions', () => {
    const document = parseHtml('<iframe class="ead-iframe"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(false)
  })

  it('should refuse a lone percentage height', () => {
    const document = parseHtml('<iframe style="height: 100%;"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(false)
  })

  it('should read the style percentage over a pixel attribute', () => {
    const document = parseHtml(html`
      <iframe
        width="500"
        height="300"
        style="width: 100%; height: 100%;"
      ></iframe>
    `)
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(true)
  })

  it('should read the style pixels over a percentage attribute', () => {
    const document = parseHtml(html`
      <iframe
        width="100%"
        height="100%"
        style="width: 500px; height: 300px;"
      ></iframe>
    `)
    const element = queryElement(document, 'iframe')

    expect(isPercentageSized(element)).toBe(false)
  })
})

describeForEachParser('getStylePairRatio', (parseHtml) => {
  it('should read a small unitless pair as the shape it spells', () => {
    const document = parseHtml('<div style="width: 16; height: 9;"></div>')
    const element = queryElement(document, 'div')

    expect(getStylePairRatio(element)).toBe('16/9')
  })

  // Above the ceiling the same spelling is a forgotten unit on a real box, which
  // getElementDimensions already reads as pixels.
  it('should refuse a large pair', () => {
    const document = parseHtml('<div style="width: 540; height: 300;"></div>')
    const element = queryElement(document, 'div')

    expect(getStylePairRatio(element)).toBeUndefined()
  })

  // The unit changes nothing: no player is nine pixels tall either way, so the pair is a shape
  // however it is spelled.
  it('should read a small pair that carries its unit as the same shape', () => {
    const document = parseHtml('<div style="width: 16px; height: 9px;"></div>')
    const element = queryElement(document, 'div')

    expect(getStylePairRatio(element)).toBe('16/9')
  })

  // What the ceiling actually admits, and why nothing is lost by it: every small pair on a carrier
  // in the corpus is a social button, and each is stripped as non-content before a size is asked
  // for. Facebook's is 88x21, Google's 90x20 and 32x20, Twitter's 61x20.
  it('should read a social button box as a shape', () => {
    const document = parseHtml('<iframe style="width: 88px; height: 21px;"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(getStylePairRatio(element)).toBe('88/21')
  })

  // A fixed-height bar states a real width beside a small height, so both halves have to be under
  // the ceiling. archive.org's audio player is 350x30.
  it('should refuse a pair where only the height is small', () => {
    const document = parseHtml('<iframe style="width: 350px; height: 30px;"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(getStylePairRatio(element)).toBeUndefined()
  })

  // Zero is the one length CSS takes bare, and a zero pair is a decorative div rather than a
  // carrier.
  it('should refuse a zero pair', () => {
    const document = parseHtml('<div style="width: 0; height: 0; border-top: 2px solid red"></div>')
    const element = queryElement(document, 'div')

    expect(getStylePairRatio(element)).toBeUndefined()
  })

  it('should refuse a lone unitless length', () => {
    const document = parseHtml('<div style="height: 9;"></div>')
    const element = queryElement(document, 'div')

    expect(getStylePairRatio(element)).toBeUndefined()
  })

  // A dimension attribute is a box the browser did apply, and dimensions outrank a ratio.
  it('should refuse where the element states a dimension attribute', () => {
    const document = parseHtml('<iframe width="640" style="width: 16; height: 9;"></iframe>')
    const element = queryElement(document, 'iframe')

    expect(getStylePairRatio(element)).toBeUndefined()
  })
})

describeForEachParser('getElementDimensions', (parseHtml) => {
  it('should return both dimensions from attributes', () => {
    const document = parseHtml('<img width="320" height="240">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 320, height: 240 })
  })

  it('should return only width when only width attribute is set', () => {
    const document = parseHtml('<img width="100">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 100, height: undefined })
  })

  it('should read px-suffixed dimensions from style when attributes are missing', () => {
    const document = parseHtml('<img style="width: 50px; height: 25px">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 50, height: 25 })
  })

  it('should drop a width that a container-wide min-width overrides', () => {
    const document = parseHtml(
      '<iframe style="width: 1px; min-width: 100%; height: 700px; border: none;"></iframe>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getElementDimensions(iframe)).toEqual({ width: undefined, height: 700 })
  })

  it('should drop a width attribute that a container-wide min-width overrides', () => {
    const document = parseHtml('<iframe width="1" height="700" style="min-width: 100%"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getElementDimensions(iframe)).toEqual({ width: undefined, height: 700 })
  })

  it('should keep a width beside a min-width narrower than the container', () => {
    const document = parseHtml(
      '<iframe style="width: 640px; min-width: 50%; height: 360px"></iframe>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getElementDimensions(iframe)).toEqual({ width: 640, height: 360 })
  })

  it('should fall back to style when attribute is non-numeric', () => {
    const document = parseHtml('<img width="auto" style="width: 200px">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 200, height: undefined })
  })

  it('should read a px-suffixed attribute the way the browser does', () => {
    const document = parseHtml('<iframe width="100%" height="900px"></iframe>')
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: undefined, height: 900 })
  })

  it('should read any unit suffix as pixels the way the browser does', () => {
    const document = parseHtml('<iframe width="600 px" height="900pt"></iframe>')
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: 600, height: 900 })
  })

  it('should keep a px-suffixed tracking pixel size parseable', () => {
    const document = parseHtml('<img width="1px" height="1px">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 1, height: 1 })
  })

  it('should treat an empty attribute as absent rather than zero', () => {
    const document = parseHtml('<img width="" height="">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: undefined, height: undefined })
  })

  it('should treat a negative attribute as absent', () => {
    const document = parseHtml('<iframe width="560" height="-315"></iframe>')
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: 560, height: undefined })
  })

  it('should keep a zero attribute', () => {
    const document = parseHtml('<img width="0" height="0">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 0, height: 0 })
  })

  it('should fall back to style when the attribute is empty', () => {
    const document = parseHtml('<img width="" style="width: 300px; height: 200px">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 300, height: 200 })
  })

  it('should read both dimensions from data-image-dimensions', () => {
    const document = parseHtml('<img data-image-dimensions="2500x1695">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 2500, height: 1695 })
  })

  it('should prefer real attributes over data-image-dimensions', () => {
    const document = parseHtml('<img width="800" height="600" data-image-dimensions="2500x1695">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 800, height: 600 })
  })

  it('should prefer data-image-dimensions over style', () => {
    const document = parseHtml(
      '<img data-image-dimensions="2500x1695" style="width: 300px; height: 200px">',
    )
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 2500, height: 1695 })
  })

  it('should ignore a malformed data-image-dimensions value', () => {
    const document = parseHtml('<img data-image-dimensions="wide">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: undefined, height: undefined })
  })

  it('should prefer a pixel style over the attribute the way the browser does', () => {
    const document = parseHtml('<img width="100" style="width: 999px">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 999, height: undefined })
  })

  it('should drop an attribute width that a percentage style overrides', () => {
    const document = parseHtml(
      '<iframe width="300" height="150" style="width: 100%; height: 600px;"></iframe>',
    )
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: undefined, height: 600 })
  })

  it('should drop an attribute width that a percentage style overrides beside no height', () => {
    const document = parseHtml('<iframe width="560" height="315" style="width: 100%"></iframe>')
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: undefined, height: 315 })
  })

  it('should keep the attribute width beside a percentage style and no height', () => {
    const document = parseHtml('<img height="auto" width="630" style="display:block;width:100%;">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 630, height: undefined })
  })

  it('should keep the attribute pair of a frame that fills its wrapper', () => {
    const document = parseHtml(
      '<iframe width="678" height="381" style="position: absolute; width: 100%; height: 100%;"></iframe>',
    )
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: 678, height: 381 })
  })

  it('should keep the attribute pair beside a percentage width and an auto height', () => {
    const document = parseHtml('<img width="800" height="600" style="width: 100%; height: auto">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 800, height: 600 })
  })

  it('should keep the attribute pair beside a pixel width and an auto height', () => {
    const document = parseHtml('<img width="1024" height="768" style="width: 300px; height: auto">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 1024, height: 768 })
  })

  it('should keep the attribute pair beside an auto width and a pixel height', () => {
    const document = parseHtml('<img width="1024" height="768" style="width: auto; height: 225px">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 1024, height: 768 })
  })

  it('should keep data-image-dimensions beside a percentage width with no attribute', () => {
    const document = parseHtml(
      '<img data-image-dimensions="2500x1695" style="width: 100%; height: 300px">',
    )
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 2500, height: 1695 })
  })

  it('should keep the attribute pair beside a percentage width and a calculated height', () => {
    const document = parseHtml(
      '<iframe style="border: 1px solid #aaa; width: 100%; height: calc(100vh - 100px);" width="700" height="905"></iframe>',
    )
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: 700, height: 905 })
  })

  it('should keep the attribute beside a style length with no unit', () => {
    const document = parseHtml('<iframe width="560" height="315" style="height: 400"></iframe>')
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: 560, height: 315 })
  })

  it('should keep the attribute beside a negative pixel style', () => {
    const document = parseHtml('<iframe width="560" height="315" style="height: -10px"></iframe>')
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: 560, height: 315 })
  })

  it('should keep the attribute beside a zero pixel style a script resizes', () => {
    const document = parseHtml(
      '<iframe height="550" width="100%" onload="iFrameResize();" style="overflow: hidden; height: 0px;"></iframe>',
    )
    const frame = queryElement(document, 'iframe')

    expect(getElementDimensions(frame)).toEqual({ width: undefined, height: 550 })
  })

  it('should keep the attribute beside an auto style', () => {
    const document = parseHtml('<img width="800" height="600" style="height: auto">')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: 800, height: 600 })
  })

  it('should return both undefined for an element with neither', () => {
    const document = parseHtml('<img>')
    const image = queryElement(document, 'img')

    expect(getElementDimensions(image)).toEqual({ width: undefined, height: undefined })
  })

  // A feed writes the attribute, so the read has to stay linear in its length. This input took
  // 6.8 seconds before the unit was bounded and takes 2 milliseconds now, so the threshold sits
  // an order of magnitude above the fast path and an order below the slow one: a loaded machine
  // moves it nowhere near either side.
  it('should read a long unit-like attribute in linear time', () => {
    const document = parseHtml(`<img width="${'a'.repeat(120000)}1">`)
    const image = queryElement(document, 'img')
    const start = performance.now()

    expect(getElementDimensions(image)).toEqual({ width: undefined, height: undefined })
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describeForEachParser('isElementHidden', (parseHtml) => {
  it('should return true for the hidden attribute', () => {
    const document = parseHtml('<div hidden>x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(true)
  })

  it('should return true for inline display:none', () => {
    const document = parseHtml('<div style="display: none">x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(true)
  })

  it('should return true for inline visibility:hidden', () => {
    const document = parseHtml('<div style="visibility: hidden">x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(true)
  })

  it('should match display:none among other declarations', () => {
    const document = parseHtml('<div style="color: red; display: none">x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(true)
  })

  it('should match display:none whatever the case of the property', () => {
    const document = parseHtml('<div style="DISPLAY: NONE">x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(true)
  })

  it('should not treat opacity:0 as hidden', () => {
    const document = parseHtml('<div style="opacity: 0">x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(false)
  })

  it('should not treat a 0×0 size as hidden', () => {
    const document = parseHtml('<div style="width: 0; height: 0">x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(false)
  })

  it('should return false for a visible element', () => {
    const document = parseHtml('<div style="color: red">x</div>')
    const element = queryElement(document, 'div')

    expect(isElementHidden(element)).toBe(false)
  })
})

describeForEachParser('hasZeroOpacity', (parseHtml) => {
  it('should return true for a zero opacity', () => {
    const document = parseHtml('<img src="beacon.gif" style="opacity:0">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(true)
  })

  it('should return true for a zero written with decimals', () => {
    const document = parseHtml('<img src="beacon.gif" style="opacity:0.0">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(true)
  })

  it('should return true for a zero the publisher marked important', () => {
    const document = parseHtml('<img src="beacon.gif" style="opacity:0!important">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(true)
  })

  it('should return true for a zero written as a percentage', () => {
    const document = parseHtml('<img src="beacon.gif" style="opacity:0%">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(true)
  })

  it('should return false for a partial percentage', () => {
    const document = parseHtml('<img src="faded.jpg" style="opacity:50%">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(false)
  })

  it('should return false for a partial opacity', () => {
    const document = parseHtml('<img src="faded.jpg" style="opacity:0.5">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(false)
  })

  // Number.parseFloat reads this as zero, and CSS has no such spelling for a number.
  it('should return false for a value CSS cannot state', () => {
    const document = parseHtml('<img src="photo.jpg" style="opacity:0x0">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(false)
  })

  it('should return false when no opacity is stated', () => {
    const document = parseHtml('<img src="photo.jpg" style="display:block">')
    const image = queryElement(document, 'img')

    expect(hasZeroOpacity(image)).toBe(false)
  })
})

describeForEachParser('getWrapperRatio reading only the element itself', (parseHtml) => {
  it('should read the aspect-ratio property from the element itself', () => {
    const document = parseHtml('<iframe style="aspect-ratio: 21 / 9"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBe('21/9')
  })

  it('should read a ratio written after the auto keyword', () => {
    const document = parseHtml('<iframe style="aspect-ratio: auto 16 / 9"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBe('16/9')
  })

  it('should read a ratio written before the auto keyword', () => {
    const document = parseHtml('<iframe style="aspect-ratio: 16 / 9 auto"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBe('16/9')
  })

  // A feed writes the attribute, so the read has to stay linear in its length. This input took
  // 2 seconds before the keyword was dropped by token and takes 3 milliseconds now, so the
  // threshold sits well clear of both and a loaded machine cannot flip it.
  it('should read a ratio holding a long run of spaces in linear time', () => {
    const document = parseHtml(`<iframe style="aspect-ratio: 16${' '.repeat(120000)}9"></iframe>`)
    const iframe = queryElement(document, 'iframe')
    const start = performance.now()

    expect(getWrapperRatio(iframe, 0)).toBeUndefined()
    expect(performance.now() - start).toBeLessThan(500)
  })

  it('should read a wp-embed-aspect class from the element itself', () => {
    const document = parseHtml('<figure class="wp-embed-aspect-4-3"></figure>')
    const figure = queryElement(document, 'figure')

    expect(getWrapperRatio(figure, 0)).toBe('4/3')
  })

  it('should read a padding hack from the element itself', () => {
    const document = parseHtml('<div style="padding-bottom:25%"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBe('100/25')
  })

  it('should read a max-width and max-height pair as a ratio', () => {
    const document = parseHtml('<iframe style="max-width:800px;max-height:600px"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBe('800/600')
  })

  it('should ignore a lone max-width, which says nothing about shape', () => {
    const document = parseHtml('<iframe style="max-width:800px;min-width:325px"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBeUndefined()
  })

  it('should ignore a lone max-height', () => {
    const document = parseHtml('<iframe style="max-height:600px"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBeUndefined()
  })

  // The caps are the weakest source, so a stated ratio on the same element outranks them.
  it('should prefer a stated aspect-ratio over the caps', () => {
    const document = parseHtml(
      '<iframe style="aspect-ratio: 21 / 9;max-width:800px;max-height:600px"></iframe>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBe('21/9')
  })

  it('should prefer a padding hack over the caps', () => {
    const document = parseHtml(
      '<div style="padding-bottom:25%;max-width:800px;max-height:600px"></div>',
    )
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBe('100/25')
  })

  it('should ignore caps stated in a unit that is not pixels', () => {
    const document = parseHtml('<iframe style="max-width:80em;max-height:60em"></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBeUndefined()
  })

  it('should return undefined when the element declares no ratio', () => {
    const document = parseHtml('<iframe></iframe>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe, 0)).toBeUndefined()
  })

  it('should return undefined for an out-of-range aspect-ratio value', () => {
    const document = parseHtml('<div style="aspect-ratio: 0 / 0"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBeUndefined()
  })

  // The padding hack encodes the ratio as a percentage of the width. A pixel padding is
  // ordinary spacing.
  it('should read the padding hack from the shorthand', () => {
    const document = parseHtml('<div style="padding: 0 0 56.25%"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBe('100/56.25')
  })

  it('should read the padding hack from the four-sided shorthand', () => {
    const document = parseHtml('<div style="padding: 0 0 56.25% 0"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBe('100/56.25')
  })

  it('should read the padding hack from the top-only shorthand', () => {
    const document = parseHtml('<div style="padding:56.25% 0 0 0;position:relative;"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBe('100/56.25')
  })

  it('should read the padding hack from the three-value top-only shorthand', () => {
    const document = parseHtml('<div style="padding: 56.25% 0 0"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBe('100/56.25')
  })

  it('should ignore a shorthand bottom that a later longhand zeroes', () => {
    const document = parseHtml('<div style="padding: 0 0 56.25%; padding-bottom: 0"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBeUndefined()
  })

  it('should ignore a shorthand top that a later longhand zeroes', () => {
    const document = parseHtml('<div style="padding: 56.25% 0 0; padding-top: 0"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBeUndefined()
  })

  // One or two values pad every side alike, which is spacing and says nothing about shape.
  it('should ignore a shorthand padding that states no bottom of its own', () => {
    const document = parseHtml('<div style="padding: 5%"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBeUndefined()
  })

  it('should ignore padding stated in pixels', () => {
    const document = parseHtml('<div style="padding-bottom: 20px"></div>')
    const div = queryElement(document, 'div')

    expect(getWrapperRatio(div, 0)).toBeUndefined()
  })
})

describeForEachParser('getWrapperRatio', (parseHtml) => {
  it('should read the ratio from a wp-embed-aspect class on an ancestor', () => {
    const document = parseHtml(
      '<figure class="wp-block-embed wp-embed-aspect-4-3"><div class="wp-block-embed__wrapper"><iframe></iframe></div></figure>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBe('4/3')
  })

  it('should read the ratio from an inline aspect-ratio property', () => {
    const document = parseHtml('<div style="aspect-ratio: 16 / 9"><iframe></iframe></div>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBe('16/9')
  })

  it('should read a single-number aspect-ratio as width over height', () => {
    const document = parseHtml('<div style="aspect-ratio: 1.5"><iframe></iframe></div>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBe('1.5/1')
  })

  it('should read the ratio from an inline padding hack on an ancestor', () => {
    const document = parseHtml('<div style="padding-bottom:50%"><iframe></iframe></div>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBe('100/50')
  })

  it('should read a padding-top hack beside a zero padding-bottom', () => {
    const document = parseHtml(
      '<div style="position: relative; width: 100%; height: 0; padding-top: 56.2500%; padding-bottom: 0;"><iframe></iframe></div>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBe('100/56.25')
  })

  it('should read a padding-top hack beside a zero-percent padding-bottom', () => {
    const document = parseHtml(
      '<div style="padding-top: 75%; padding-bottom: 0%"><iframe></iframe></div>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBe('100/75')
  })

  it('should not read a padding-top hack beside a pixel padding-bottom', () => {
    const document = parseHtml(
      '<div style="padding-top: 10%; padding-bottom: 20px"><iframe></iframe></div>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBeUndefined()
  })

  it('should not read a padding-top hack beside an em padding-bottom', () => {
    const document = parseHtml(
      '<div style="padding-top: 5%; padding-bottom: 1em"><iframe></iframe></div>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBeUndefined()
  })

  it('should return undefined when no ancestor carries an aspect signal', () => {
    const document = parseHtml('<p><iframe></iframe></p>')
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBeUndefined()
  })

  it('should return undefined for out-of-range wrapper values', () => {
    const document = parseHtml(
      '<figure class="wp-embed-aspect-0-0"><div style="padding-bottom:0%"><iframe></iframe></div></figure>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBeUndefined()
  })

  it('should not look beyond the ancestor depth limit', () => {
    const document = parseHtml(
      '<div style="padding-bottom:50%"><div><div><div><iframe></iframe></div></div></div></div>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBeUndefined()
  })

  it('should honor a custom maxDepth argument', () => {
    const document = parseHtml('<div style="padding-bottom:50%"><iframe></iframe></div>')
    const iframe = queryElement(document, 'iframe')

    // maxDepth 0 checks only the element itself. The wrapper is one level up.
    expect(getWrapperRatio(iframe, 0)).toBeUndefined()
    expect(getWrapperRatio(iframe, 1)).toBe('100/50')
  })

  it('should not read a wrapper that holds the element plus siblings', () => {
    const document = parseHtml(
      '<div style="aspect-ratio:16/9"><iframe></iframe><p>caption</p></div>',
    )
    const iframe = queryElement(document, 'iframe')

    expect(getWrapperRatio(iframe)).toBeUndefined()
  })
})

// The lookup several platforms need to reach the inline `<script>` that configures a player:
// Podlove and JW Player both use it, so the branches are pinned here rather than through
// whichever caller happens to exercise them.
describeForEachParser('findConfigScript', (parseHtml) => {
  const find = (markup: string) => {
    const document = parseHtml(markup)

    return findConfigScript(queryElement(document, '.player'))
  }

  it('should take the script sitting directly beside the player', () => {
    const value = html`
      <div>
        <div class="player" id="player"></div>
        <script>config()</script>
      </div>
    `
    const textContent = find(value)?.textContent

    expect(textContent).toBe('config()')
  })

  // `wrapBareInlineInParagraphs` runs before the widget pass, so by then a bare script is
  // inside a paragraph and the player's sibling is that paragraph rather than the script.
  it('should look inside a sibling that wraps the script', () => {
    const value = html`
      <div>
        <div class="player" id="player"></div>
        <p><script>config()</script></p>
      </div>
    `
    const textContent = find(value)?.textContent

    expect(textContent).toBe('config()')
  })

  // Where one item holds several players, each script names its own container, so the id is
  // what pairs them once they are no longer adjacent.
  it('should match a distant script by the player id it names', () => {
    const value = html`
      <div>
        <div class="player" id="player"></div>
        <p>Prose between the player and its script.</p>
        <script>setup("player")</script>
      </div>
    `
    const textContent = find(value)?.textContent

    expect(textContent).toBe('setup("player")')
  })

  it('should state nothing when a distant script names another player', () => {
    const value = html`
      <div>
        <div class="player" id="player"></div>
        <p>Prose.</p>
        <script>setup("other")</script>
      </div>
    `

    expect(find(value)).toBeUndefined()
  })

  // With no id there is nothing to pair a distant script against, so the walk stops.
  it('should state nothing when the player carries no id', () => {
    const value = html`
      <div>
        <div class="player"></div>
        <p>Prose.</p>
        <script>setup("player")</script>
      </div>
    `

    expect(find(value)).toBeUndefined()
  })

  it('should state nothing when there is no script at all', () => {
    const value = '<div><div class="player" id="player"></div></div>'

    expect(find(value)).toBeUndefined()
  })
})

// Nothing is reduced or approximated: the numbers a source stated are the numbers written, so a
// reader can trace the value back. CSS renders every spelling of a shape identically.
describe('formatRatio', () => {
  it('should write a pair as stated, without reducing it', () => {
    expect(formatRatio(800, 600)).toBe('800/600')
    expect(formatRatio(16, 9)).toBe('16/9')
  })

  it('should keep the padding hack percentage as a decimal denominator', () => {
    expect(formatRatio(100, 56.25)).toBe('100/56.25')
  })

  it('should write a bare decimal over one', () => {
    expect(formatRatio(1.33333333333333)).toBe('1.33333333333333/1')
    expect(formatRatio(4)).toBe('4/1')
  })

  it('should state a portrait ratio with the larger number second', () => {
    expect(formatRatio(9, 16)).toBe('9/16')
  })
})

describe('parseRatio', () => {
  it('should parse the colon form', () => {
    expect(parseRatio('16:9')).toBe('16/9')
  })

  it('should parse the slash form', () => {
    expect(parseRatio('16/9')).toBe('16/9')
  })

  it('should allow spaces around the separator', () => {
    expect(parseRatio('16 : 9')).toBe('16/9')
    expect(parseRatio('690 / 362')).toBe('690/362')
  })

  it('should parse a bare decimal as width over height', () => {
    expect(parseRatio('1.5')).toBe('1.5/1')
    expect(parseRatio('1.77777777777778')).toBe('1.77777777777778/1')
  })

  it('should keep a portrait ratio in the order it was stated', () => {
    expect(parseRatio('9:16')).toBe('9/16')
  })

  it('should reject a zero part', () => {
    expect(parseRatio('0:9')).toBeUndefined()
    expect(parseRatio('0')).toBeUndefined()
  })

  it('should reject a non-numeric value', () => {
    expect(parseRatio('wide')).toBeUndefined()
    expect(parseRatio('1.2.3')).toBeUndefined()
  })

  it('should reject an empty string', () => {
    expect(parseRatio('')).toBeUndefined()
  })
})

describeForEachParser('hasAncestorWithTagName', (parseHtml) => {
  const tagSet = new Set(['pre', 'code'])

  it('should return true when direct parent matches', () => {
    const document = parseHtml('<pre><span>x</span></pre>')
    const span = queryElement(document, 'span')

    expect(hasAncestorWithTagName(span, tagSet)).toBe(true)
  })

  it('should return true when a deeply nested ancestor matches', () => {
    const document = parseHtml('<pre><div><section><span>x</span></section></div></pre>')
    const span = queryElement(document, 'span')

    expect(hasAncestorWithTagName(span, tagSet)).toBe(true)
  })

  it('should return false when no ancestor matches', () => {
    const document = parseHtml('<div><p><span>x</span></p></div>')
    const span = queryElement(document, 'span')

    expect(hasAncestorWithTagName(span, tagSet)).toBe(false)
  })

  it('should return false when node has no parent', () => {
    const document = parseHtml('')
    const orphan = document.createElement('span')

    expect(hasAncestorWithTagName(orphan, tagSet)).toBe(false)
  })

  it('should return false for an empty Set', () => {
    const document = parseHtml('<pre><span>x</span></pre>')
    const span = queryElement(document, 'span')

    expect(hasAncestorWithTagName(span, new Set())).toBe(false)
  })

  it('should stop walking at the stopAt boundary', () => {
    const document = parseHtml('<pre><div><span>x</span></div></pre>')
    const span = queryElement(document, 'span')
    const div = queryElement(document, 'div')

    expect(hasAncestorWithTagName(span, tagSet, div)).toBe(false)
  })

  it('should not check the stopAt boundary itself', () => {
    const document = parseHtml('<pre><span>x</span></pre>')
    const span = queryElement(document, 'span')
    const pre = queryElement(document, 'pre')

    expect(hasAncestorWithTagName(span, tagSet, pre)).toBe(false)
  })
})

describeForEachParser('isEmptyElement', (parseHtml) => {
  it('should treat an element with no children and no text as empty', () => {
    const document = parseHtml('<div></div>')
    const element = queryElement(document, 'div')

    expect(isEmptyElement(element)).toBe(true)
  })

  it('should treat an element carrying only attributes as empty', () => {
    const document = parseHtml('<div id="embed-1" data-src="https://example.com/post"></div>')
    const element = queryElement(document, 'div')

    expect(isEmptyElement(element)).toBe(true)
  })

  it('should treat whitespace-only text as empty', () => {
    const document = parseHtml('<div>\n  \n</div>')
    const element = queryElement(document, 'div')

    expect(isEmptyElement(element)).toBe(true)
  })

  it('should treat an element holding text as not empty', () => {
    const document = parseHtml('<div>Example</div>')
    const element = queryElement(document, 'div')

    expect(isEmptyElement(element)).toBe(false)
  })

  it('should treat an element holding a child element as not empty', () => {
    const document = parseHtml('<div><img src="https://example.com/a.jpg"></div>')
    const element = queryElement(document, 'div')

    expect(isEmptyElement(element)).toBe(false)
  })

  it('should treat an element whose only child is itself empty as not empty', () => {
    const document = parseHtml('<div><span></span></div>')
    const element = queryElement(document, 'div')

    expect(isEmptyElement(element)).toBe(false)
  })
})

describeForEachParser('setInnerHtml', (parseHtml) => {
  it('should parse markup that follows a doctype', () => {
    const element = parseHtml('').createElement('div')
    setInnerHtml(element, '<!DOCTYPE html>\n<p>Kosakata alat kesehatan.</p>')
    const textContent = element.querySelector('p')?.textContent

    expect(textContent).toBe('Kosakata alat kesehatan.')
  })

  it('should parse markup that follows a lowercase doctype', () => {
    const element = parseHtml('').createElement('div')
    setInnerHtml(element, '<!doctype html>\n<p>Kosakata alat kesehatan.</p>')
    const textContent = element.querySelector('p')?.textContent

    expect(textContent).toBe('Kosakata alat kesehatan.')
  })

  it('should parse markup that follows a doctype with a public identifier', () => {
    const element = parseHtml('').createElement('div')
    setInnerHtml(
      element,
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">\n<p>Kosakata alat kesehatan.</p>',
    )
    const textContent = element.querySelector('p')?.textContent

    expect(textContent).toBe('Kosakata alat kesehatan.')
  })
})

describeForEachParser('removeWithEmptyWrappers', (parseHtml) => {
  it('should remove a bare element with no wrapper', () => {
    const document = parseHtml('<p>Keep</p><img src="https://example.com/a.jpg">')
    removeWithEmptyWrappers(queryElement(document, 'img'))

    expect(document.body.innerHTML).toBe('<p>Keep</p>')
  })

  it('should remove an empty wrapping figure', () => {
    const document = parseHtml('<figure><img src="https://example.com/a.jpg"></figure>')
    removeWithEmptyWrappers(queryElement(document, 'img'))

    expect(document.body.innerHTML).toBe('')
  })

  it('should remove an empty wrapping anchor', () => {
    const document = parseHtml(
      '<a href="https://example.com"><img src="https://example.com/a.jpg"></a>',
    )
    removeWithEmptyWrappers(queryElement(document, 'img'))

    expect(document.body.innerHTML).toBe('')
  })

  it('should remove nested empty wrappers', () => {
    const document = parseHtml(
      '<figure><a href="https://example.com"><img src="https://example.com/a.jpg"></a></figure>',
    )
    removeWithEmptyWrappers(queryElement(document, 'img'))

    expect(document.body.innerHTML).toBe('')
  })

  it('should keep a wrapper that still has other content', () => {
    const document = parseHtml(
      '<figure><img src="https://example.com/a.jpg"><figcaption>Caption</figcaption></figure>',
    )
    removeWithEmptyWrappers(queryElement(document, 'img'))

    expect(document.body.innerHTML).toBe('<figure><figcaption>Caption</figcaption></figure>')
  })

  it('should not unwrap a non-anchor/figure parent', () => {
    const document = parseHtml('<div><img src="https://example.com/a.jpg"></div>')
    removeWithEmptyWrappers(queryElement(document, 'img'))

    expect(document.body.innerHTML).toBe('<div></div>')
  })
})

describeForEachParser('walkElements', (parseHtml) => {
  it('should visit elements in document order', () => {
    const document = parseHtml('<div><p>one</p><span>two</span></div><section>three</section>')
    const visited: Array<string> = []

    walkElements(document, (element) => {
      visited.push(element.localName)
    })

    expect(visited).toEqual(['html', 'head', 'body', 'div', 'p', 'span', 'section'])
  })

  it('should stop the walk when the visitor returns true', () => {
    const document = parseHtml('<p>one</p><span>two</span><p>three</p>')
    const visited: Array<string> = []

    const stopped = walkElements(document, (element) => {
      visited.push(element.localName)
      return element.localName === 'span'
    })

    expect(stopped).toBe(true)
    expect(visited).toEqual(['html', 'head', 'body', 'p', 'span'])
  })

  it('should return false when the walk completes without stopping', () => {
    const document = parseHtml('<p>one</p>')

    expect(walkElements(document, () => undefined)).toBe(false)
  })

  it('should skip template subtrees, matching querySelectorAll traversal', () => {
    const document = parseHtml('<template><p class="inside">x</p></template><p>outside</p>')
    const visited: Array<string> = []

    walkElements(document, (element) => {
      visited.push(element.localName)
    })

    // Only the <p> outside the template is seen.
    expect(visited.filter((name) => name === 'p')).toHaveLength(1)
    expect(document.querySelectorAll('.inside')).toHaveLength(0)
  })
})

describeForEachParser('find', (parseHtml) => {
  it('should return the first matching descendant', () => {
    const document = parseHtml('<div><p class="a">first</p><p class="a">second</p></div>')
    const element = queryElement(document, 'div')
    const textContent = find(element, '.a')?.textContent

    expect(textContent).toBe('first')
  })

  it('should return the first descendant satisfying the predicate', () => {
    const document = parseHtml('<div><p class="a">skip</p><p class="a" data-keep>keep</p></div>')
    const element = queryElement(document, 'div')
    const predicate = (node: Element) => node.hasAttribute('data-keep')
    const textContent = find(element, '.a', predicate)?.textContent

    expect(textContent).toBe('keep')
  })

  it('should return undefined when nothing matches the predicate', () => {
    const document = parseHtml('<div><p class="a">only</p></div>')
    const element = queryElement(document, 'div')

    expect(find(element, '.a', () => false)).toBeUndefined()
  })

  it('should return undefined for a nullish element', () => {
    expect(find(undefined, '.a')).toBeUndefined()
  })
})

describeForEachParser('text', (parseHtml) => {
  it('should return the trimmed text of a descendant', () => {
    const document = parseHtml('<div><p class="a"> spaced </p></div>')
    const element = queryElement(document, 'div')

    expect(text(element, '.a')).toBe('spaced')
  })

  it('should return the trimmed text of the element itself without a selector', () => {
    const document = parseHtml('<p> spaced </p>')
    const element = queryElement(document, 'p')

    expect(text(element)).toBe('spaced')
  })

  it('should return undefined for blank text', () => {
    const document = parseHtml('<div><p class="a">   </p></div>')
    const element = queryElement(document, 'div')

    expect(text(element, '.a')).toBeUndefined()
  })

  it('should return undefined for a lone next-line character', () => {
    const document = parseHtml('<div><p class="a">\u0085</p></div>')
    const element = queryElement(document, 'div')

    expect(text(element, '.a')).toBeUndefined()
  })

  it('should return undefined for a nullish element', () => {
    expect(text(undefined)).toBeUndefined()
  })

  it('should return the trimmed text of a text node', () => {
    const document = parseHtml('<a href="#intro"> # </a>')
    const anchor = queryElement(document, 'a')

    expect(text(anchor.firstChild)).toBe('#')
  })
})

describeForEachParser('findNextContentSibling', (parseHtml) => {
  it('should skip whitespace and line breaks to the next element', () => {
    const document = parseHtml(
      '<p><img src="https://example.com/a.jpg"><br> <br><a href="https://example.com/">Label</a></p>',
    )
    const image = queryElement(document, 'img')
    const label = queryElement(document, 'a')

    expect(findNextContentSibling(image)).toBe(label)
  })

  it('should stop at a text node with words in it', () => {
    const document = parseHtml(
      '<p><img src="https://example.com/a.jpg"> Caption <a href="https://example.com/">Label</a></p>',
    )
    const image = queryElement(document, 'img')
    const sibling = findNextContentSibling(image)

    expect(sibling?.textContent).toBe(' Caption ')
  })

  it('should return undefined when only whitespace and breaks follow', () => {
    const document = parseHtml('<p><img src="https://example.com/a.jpg"> <br></p>')
    const image = queryElement(document, 'img')

    expect(findNextContentSibling(image)).toBeUndefined()
  })
})

describeForEachParser('collectParagraphs', (parseHtml) => {
  const readTexts = (value: string): Array<string> => {
    const element = queryElement(parseHtml(value), 'body > *')

    return collectParagraphs(element).map((paragraph) => {
      return paragraph
        .map((node) => node.textContent)
        .join('')
        .trim()
    })
  }

  it('should read every paragraph element', () => {
    const value = '<blockquote><p>First</p><p>Second</p></blockquote>'
    const expected = ['First', 'Second']

    expect(readTexts(value)).toEqual(expected)
  })

  it('should read a loose run beside a block as a paragraph', () => {
    const value =
      '<blockquote><p>Tweet text</p>— Example (@example) <a href="https://example.com/">May 21</a></blockquote>'
    const expected = ['Tweet text', '— Example (@example) May 21']

    expect(readTexts(value)).toEqual(expected)
  })

  it('should split a loose run at two line breaks', () => {
    const value = '<blockquote>First<br> <br>Second</blockquote>'
    const expected = ['First', 'Second']

    expect(readTexts(value)).toEqual(expected)
  })

  it('should keep a single line break inside one run', () => {
    const value = '<div>First line<br>second line</div>'
    const expected = ['First linesecond line']

    expect(readTexts(value)).toEqual(expected)
  })

  it('should read the only run of a div as a paragraph', () => {
    const value = '<div>Loose text</div>'
    const expected = ['Loose text']

    expect(readTexts(value)).toEqual(expected)
  })

  it('should read no paragraph from the only run of a blockquote', () => {
    const value = '<blockquote>Tweet text <a href="https://example.com/">May 21</a></blockquote>'

    expect(readTexts(value)).toHaveLength(0)
  })

  it('should read no paragraph from a run inside a heading', () => {
    const value = '<div><h2>Heading <span>text</span></h2></div>'

    expect(readTexts(value)).toHaveLength(0)
  })

  it('should leave media at the edge of a run out of its paragraph', () => {
    const value =
      '<div><iframe src="https://example.com/player"></iframe><a href="https://example.com/">Artist</a> · <a href="https://example.com/track">Track</a></div>'
    const element = queryElement(parseHtml(value), 'div')
    const [paragraph] = collectParagraphs(element)
    const expected = ['a', '#text', 'a']

    expect(paragraph.map((node) => node.nodeName.toLowerCase())).toEqual(expected)
  })

  // Built by hand: no parser nests a <p>, and the paragraph passes do where they wrap a run
  // around an inline element holding a block.
  it('should read a paragraph nested in a paragraph', () => {
    const document = parseHtml('<div></div>')
    const element = queryElement(document, 'div')
    const outer = document.createElement('p')
    const inner = document.createElement('p')
    outer.append('Outer ', inner)
    inner.append('Inner')
    element.append(outer)
    const expected = 2

    expect(collectParagraphs(element).length).toBe(expected)
  })
})

describeForEachParser('hasText', (parseHtml) => {
  it('should be true for an element with text', () => {
    const document = parseHtml('<p> spaced </p>')
    const element = queryElement(document, 'p')

    expect(hasText(element)).toBe(true)
  })

  it('should be false for blank text', () => {
    const document = parseHtml('<p>   </p>')
    const element = queryElement(document, 'p')

    expect(hasText(element)).toBe(false)
  })

  it('should be false for a lone byte-order mark', () => {
    const document = parseHtml('<p>\uFEFF</p>')
    const element = queryElement(document, 'p')

    expect(hasText(element)).toBe(false)
  })

  it('should be false for a lone next-line character', () => {
    const document = parseHtml('<p>\u0085</p>')
    const element = queryElement(document, 'p')

    expect(hasText(element)).toBe(false)
  })

  it('should be false for a nullish node', () => {
    expect(hasText(undefined)).toBe(false)
  })
})

describeForEachParser('textNode', (parseHtml) => {
  it('should read only the direct text-node children', () => {
    const document = parseHtml('<div><img src="i.png"> example.com <span>ignored</span></div>')
    const element = queryElement(document, 'div')

    expect(textNode(element)).toBe('example.com')
  })

  it('should return undefined when there is no direct text', () => {
    const document = parseHtml('<div><span>nested only</span></div>')
    const element = queryElement(document, 'div')

    expect(textNode(element)).toBeUndefined()
  })

  it('should return undefined for a lone next-line character', () => {
    const document = parseHtml('<div>\u0085<span>nested only</span></div>')
    const element = queryElement(document, 'div')

    expect(textNode(element)).toBeUndefined()
  })

  it('should return undefined for a nullish element', () => {
    expect(textNode(null)).toBeUndefined()
  })
})

describeForEachParser('attr', (parseHtml) => {
  it('should return the trimmed attribute value', () => {
    const document = parseHtml('<a href=" https://example.com "></a>')
    const element = queryElement(document, 'a')

    expect(attr(element, 'href')).toBe('https://example.com')
  })

  it('should return undefined for a blank attribute', () => {
    const document = parseHtml('<a href="  "></a>')
    const element = queryElement(document, 'a')

    expect(attr(element, 'href')).toBeUndefined()
  })

  it('should return undefined for a lone next-line character', () => {
    const document = parseHtml('<a href="\u0085"></a>')
    const element = queryElement(document, 'a')

    expect(attr(element, 'href')).toBeUndefined()
  })

  it('should return undefined for a missing attribute', () => {
    const document = parseHtml('<a></a>')
    const element = queryElement(document, 'a')

    expect(attr(element, 'href')).toBeUndefined()
  })

  it('should return undefined for a nullish element', () => {
    expect(attr(undefined, 'href')).toBeUndefined()
  })
})

describeForEachParser('isInScope', (parseHtml) => {
  it('should match any element when the entry names no selector', () => {
    const document = parseHtml('<section data-track-url="https://example.com/a.mp3"></section>')
    const element = queryElement(document, 'section')
    const value: ScopedAttribute = { attribute: 'data-track-url' }

    expect(isInScope(element, value)).toBe(true)
  })

  it('should match an element the selector matches', () => {
    const document = parseHtml(html`
      <div
        class="track"
        data-track-url="https://example.com/a.mp3"
      ></div>
    `)
    const element = queryElement(document, 'div')
    const value: ScopedAttribute = {
      attribute: 'data-track-url',
      selector: '.track',
    }

    expect(isInScope(element, value)).toBe(true)
  })

  it('should not match an element outside the selector', () => {
    const document = parseHtml('<div data-track-url="https://example.com/a.mp3"></div>')
    const element = queryElement(document, 'div')
    const value: ScopedAttribute = {
      attribute: 'data-track-url',
      selector: '.track',
    }

    expect(isInScope(element, value)).toBe(false)
  })
})

describeForEachParser('flashVars', (parseHtml) => {
  // `<embed>` spells the config as its own attribute and `<object>` as a sibling `<param>`,
  // and the same snippet often carries both so a reader of one dialect sees half the markup.
  it('should read the value off the carrier itself', () => {
    const document = parseHtml('<embed src="player.swf" flashvars="config=1&id=2">')
    const element = queryElement(document, 'embed')

    expect(flashVars(element)).toBe('config=1&id=2')
  })

  it('should read the value from a sibling param', () => {
    const document = parseHtml(html`
      <object>
        <param name="flashvars" value="config=1&id=2" />
        <embed src="player.swf" />
      </object>
    `)
    const element = queryElement(document, 'embed')

    expect(flashVars(element)).toBe('config=1&id=2')
  })

  // Brightcove writes `flashVars` and Archive writes `flashvars`, on the same attribute.
  it('should match the param name whatever its casing', () => {
    const document = parseHtml(html`
      <object>
        <param name="flashVars" value="config=1" />
        <embed src="player.swf" />
      </object>
    `)
    const element = queryElement(document, 'embed')

    expect(flashVars(element)).toBe('config=1')
  })

  it('should prefer the carrier own attribute over a sibling param', () => {
    const document = parseHtml(html`
      <object>
        <param name="flashvars" value="config=sibling" />
        <embed src="player.swf" flashvars="config=own" />
      </object>
    `)
    const element = queryElement(document, 'embed')

    expect(flashVars(element)).toBe('config=own')
  })

  it('should ignore a param that names something else', () => {
    const document = parseHtml(html`
      <object>
        <param name="movie" value="player.swf" />
        <embed src="player.swf" />
      </object>
    `)
    const element = queryElement(document, 'embed')

    expect(flashVars(element)).toBeUndefined()
  })

  it('should read the param of an object carrier', () => {
    const document = parseHtml(html`
      <object data="player.swf">
        <param name="flashvars" value="config=own" />
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(flashVars(element)).toBe('config=own')
  })

  it('should not read the param of a neighbouring object', () => {
    const document = parseHtml(html`
      <p>
        <object data="first.swf"><param name="flashvars" value="config=first" /></object>
        <object data="second.swf"></object>
      </p>
    `)
    const element = document.querySelectorAll('object')[1]

    expect(flashVars(element)).toBeUndefined()
  })

  it('should not read an object param from a bare embed beside it', () => {
    const document = parseHtml(html`
      <p>
        <object data="first.swf"><param name="flashvars" value="config=first" /></object>
        <embed src="second.swf">
      </p>
    `)
    const element = queryElement(document, 'embed')

    expect(flashVars(element)).toBeUndefined()
  })

  it('should return undefined when nothing carries the config', () => {
    const document = parseHtml('<embed src="player.swf">')
    const element = queryElement(document, 'embed')

    expect(flashVars(element)).toBeUndefined()
  })

  it('should return undefined for a nullish element', () => {
    expect(flashVars(undefined)).toBeUndefined()
  })
})

describeForEachParser('flashVar', (parseHtml) => {
  it('should read the named value out of the config', () => {
    const document = parseHtml('<embed src="player.swf" flashvars="config=1&id=2">')
    const element = queryElement(document, 'embed')

    expect(flashVar(element, 'id')).toBe('2')
  })

  it('should return undefined when the config names something else', () => {
    const document = parseHtml('<embed src="player.swf" flashvars="config=1">')
    const element = queryElement(document, 'embed')

    expect(flashVar(element, 'id')).toBeUndefined()
  })

  it('should return undefined for a nullish element', () => {
    expect(flashVar(undefined, 'id')).toBeUndefined()
  })

  it('should strip the whitespace around the value', () => {
    const document = parseHtml('<embed src="player.swf" flashvars="config=1&id= 17216">')
    const element = queryElement(document, 'embed')

    expect(flashVar(element, 'id')).toBe('17216')
  })
})

describe('parseFlashVars', () => {
  it('should read every pair of the query', () => {
    const expected = {
      config: '1',
      id: '2',
    }

    expect(Object.fromEntries(parseFlashVars('config=1&id=2'))).toEqual(expected)
  })

  it('should keep the whitespace inside a value', () => {
    const title = parseFlashVars('title=Two%20words').get('title')

    expect(title).toBe('Two words')
  })

  it('should fold a twice-escaped ampersand between the pairs', () => {
    const id = parseFlashVars('bg=0xF8F8F8&amp;amp;id=17216').get('id')

    expect(id).toBe('17216')
  })

  it('should return no pairs for a missing query', () => {
    expect([...parseFlashVars(undefined)]).toHaveLength(0)
  })
})

// `flashVars` exercises this helper with one name only, so the branches its other two callers
// rest on are pinned here rather than through whichever caller happens to reach them.
describeForEachParser('paramValue', (parseHtml) => {
  it('should read the value of the named param', () => {
    const document = parseHtml(html`
      <object>
        <param name="playerkey" value="AQ~~,abc,def" />
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(paramValue(element, 'playerkey')).toBe('AQ~~,abc,def')
  })

  // The name is matched lowercased, so a caller passing anything else never matches. Brightcove
  // writes `@videoplayer` and `playerKey`, and both reach here as the lowercase spelling.
  it('should match the param name whatever the markup casing', () => {
    const document = parseHtml(html`
      <object>
        <param name="PlayerKey" value="AQ~~,abc,def" />
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(paramValue(element, 'playerkey')).toBe('AQ~~,abc,def')
  })

  it('should read the name the caller states in another casing', () => {
    const document = parseHtml(html`
      <object>
        <param name="playerkey" value="AQ~~,abc,def" />
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(paramValue(element, 'playerKey')).toBe('AQ~~,abc,def')
  })

  it('should pick the named param out of several', () => {
    const document = parseHtml(html`
      <object>
        <param name="movie" value="player.swf" />
        <param name="@videoplayer" value="6098765432" />
        <param name="wmode" value="transparent" />
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(paramValue(element, '@videoplayer')).toBe('6098765432')
  })

  // The search is over descendants, not children, because the Flash-era wrappers nest a player
  // inside a second `<object>` for the browsers that needed it.
  it('should read a param nested below the root', () => {
    const document = parseHtml(html`
      <object>
        <object>
          <param name="flashvars" value="config=1" />
        </object>
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(paramValue(element, 'flashvars')).toBe('config=1')
  })

  it('should return undefined for a param that states no value', () => {
    const document = parseHtml(html`
      <object>
        <param name="playerkey" />
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(paramValue(element, 'playerkey')).toBeUndefined()
  })

  it('should return undefined when no param carries the name', () => {
    const document = parseHtml(html`
      <object>
        <param name="movie" value="player.swf" />
      </object>
    `)
    const element = queryElement(document, 'object')

    expect(paramValue(element, 'playerkey')).toBeUndefined()
  })

  it('should return undefined for no root', () => {
    expect(paramValue(undefined, 'playerkey')).toBeUndefined()
  })
})

describe('parsePixelSize', () => {
  it('should read a bare pixel count', () => {
    expect(parsePixelSize('200')).toBe(200)
  })

  // Publishers write the unit as often as not, and coerceNumber alone rejects it.
  it('should read a count carrying the px unit', () => {
    expect(parsePixelSize('350px')).toBe(350)
  })

  it('should ignore surrounding whitespace', () => {
    expect(parsePixelSize('  90  ')).toBe(90)
  })

  it('should return undefined for another unit', () => {
    expect(parsePixelSize('100%')).toBeUndefined()
    expect(parsePixelSize('10em')).toBeUndefined()
  })

  // A stated player height of zero or five digits is a mistake, not a size. One pixel is a
  // typo too, unlike an image attribute where it is a tracking pixel.
  it('should return undefined outside the plausible range', () => {
    expect(parsePixelSize('0')).toBeUndefined()
    expect(parsePixelSize('1')).toBeUndefined()
    expect(parsePixelSize('9')).toBeUndefined()
    expect(parsePixelSize('99999')).toBeUndefined()
  })

  // A digit count reads `007` as three digits and lets 7 through.
  it('should apply the range to the value, not to how it was written', () => {
    expect(parsePixelSize('007')).toBeUndefined()
    expect(parsePixelSize('0000')).toBeUndefined()
    expect(parsePixelSize('09')).toBeUndefined()
    expect(parsePixelSize('0200')).toBe(200)
  })

  it('should return undefined for a fractional size', () => {
    expect(parsePixelSize('350.5')).toBeUndefined()
  })

  it('should return undefined for nothing at all', () => {
    expect(parsePixelSize(undefined)).toBeUndefined()
    expect(parsePixelSize('')).toBeUndefined()
    expect(parsePixelSize('abc')).toBeUndefined()
  })
})

const safeIdRegex = /^\d+$/

describe('keepIfMatches', () => {
  it('should keep a value that fits the shape', () => {
    expect(keepIfMatches('12345', safeIdRegex)).toBe('12345')
  })

  it('should drop a value that does not fit', () => {
    expect(keepIfMatches('12a45', safeIdRegex)).toBeUndefined()
  })

  it('should drop an empty or nullish value', () => {
    expect(keepIfMatches('', safeIdRegex)).toBeUndefined()
    expect(keepIfMatches(null, safeIdRegex)).toBeUndefined()
    expect(keepIfMatches(undefined, safeIdRegex)).toBeUndefined()
  })
})

describe('batchSelectors', () => {
  it('should return one batch when the selectors fit', () => {
    const value = ['.ad', 'iframe[src*="example.com"]', '#sidebar']

    expect(batchSelectors(value)).toEqual(['.ad,iframe[src*="example.com"],#sidebar'])
  })

  // The selector engine jsdom uses refuses anything over 2048 characters.
  it('should split selectors that would exceed the engine limit', () => {
    const value = Array.from({ length: 40 }, (_, index) => `.${'a'.repeat(60)}${index}`)
    const batches = batchSelectors(value)
    const selectors = batches.join(',').split(',')

    expect(batches.length).toBeGreaterThan(1)
    expect(Math.max(...batches.map((batch) => batch.length))).toBeLessThanOrEqual(2048)
    expect(selectors).toEqual(value)
  })

  it('should keep a selector longer than the limit in a batch of its own', () => {
    const value = [`.${'a'.repeat(2100)}`, '.ad']
    const batches = batchSelectors(value)

    expect(batches).toEqual([`.${'a'.repeat(2100)}`, '.ad'])
  })

  it('should return no batches for no selectors', () => {
    expect(batchSelectors([])).toHaveLength(0)
  })
})
