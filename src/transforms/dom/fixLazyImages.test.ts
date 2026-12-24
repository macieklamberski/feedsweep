import { describe, expect, it } from 'bun:test'
import { defaultLazySrcAttributes, defaultLazySrcsetAttributes } from '../../defaults/attributes.js'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { fixLazyImages } from './fixLazyImages.js'
import { flattenPictureElements } from './flattenPictureElements.js'

describeForEachParser('fixLazyImages', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [fixLazyImages(context)])
  }

  // Iterates the real default list, so every entry is exercised and a new entry
  // is covered automatically.
  it.each(defaultLazySrcAttributes)('should promote %s into src', async (attribute) => {
    const value = `<img ${attribute}="photo.jpg">`
    const expected = `<img ${attribute}="photo.jpg" src="photo.jpg">`

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the original lazy attribute after promoting', async () => {
    const value = '<img data-src="photo.jpg">'
    const expected = '<img data-src="photo.jpg" src="photo.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should extract image from noscript when sibling is lazy placeholder', async () => {
    const value = html`
      <img data-src="real.jpg">
      <noscript>
        <img src="real.jpg">
      </noscript>
    `
    const expected = '<img src="real.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep a picture whose url matchUrlFn drops beside a noscript of another picture', async () => {
    const value = html`
      <img src="https://example.com/a.jpg">
      <noscript><img src="https://example.org/pixel.jpg"></noscript>
    `
    const context: TransformContext = {
      ...baseContext,
      matchUrlFn: (url) => (url.endsWith('/a.jpg') ? '' : url),
    }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should normalize attribute case on images extracted from noscript', async () => {
    const value = html`
      <img data-src="real.jpg">
      <noscript>
        <IMG SRC="real.jpg">
      </noscript>
    `
    const expected = '<img src="real.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should extract image from noscript when sibling has only a data: placeholder', async () => {
    const value = html`
      <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
      <noscript>
        <img src="real.jpg">
      </noscript>
    `
    const expected = '<img src="real.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should extract image from noscript when it holds another size of the sibling image', async () => {
    const value = html`
      <img data-src="https://example.com/photo-300x200.jpg">
      <noscript>
        <img src="https://example.com/photo.jpg">
      </noscript>
    `
    const expected = '<img src="https://example.com/photo.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should extract noscript when the sibling names the same picture through matchUrlFn', async () => {
    const value = html`
      <img src="https://track.example/r/example.com/photo.jpg">
      <noscript>
        <img src="https://example.com/photo.jpg">
      </noscript>
    `
    const context: TransformContext = {
      ...baseContext,
      matchUrlFn: (url) => {
        return url === 'https://track.example/r/example.com/photo.jpg'
          ? 'https://example.com/photo.jpg'
          : url
      },
    }
    const expected = '<img src="https://example.com/photo.jpg">'

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should not extract noscript when the sibling names another picture without matchUrlFn', async () => {
    const value = html`
      <img src="https://track.example/r/example.com/photo.jpg">
      <noscript>
        <img src="https://example.com/photo.jpg">
      </noscript>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not extract noscript when it holds a different image than the sibling', async () => {
    const value = html`
      <img src="https://example.com/photo.jpg">
      <noscript>
        <img
          src="https://example.com/pixel.gif"
          width="1"
          height="1"
        >
      </noscript>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not extract noscript when a lazy sibling names a different image', async () => {
    const value = html`
      <img data-src="https://example.com/photo.jpg">
      <noscript>
        <img src="https://example.com/pixel.gif">
      </noscript>
    `
    const expected = html`
      <img
        data-src="https://example.com/photo.jpg"
        src="https://example.com/photo.jpg"
      >
      <noscript>
        <img src="https://example.com/pixel.gif">
      </noscript>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should not extract noscript when a srcset-only sibling names a different image', async () => {
    const value = html`
      <img srcset="https://example.com/photo-640.jpg 640w, https://example.com/photo-1280.jpg 1280w">
      <noscript>
        <img src="https://example.com/pixel.gif">
      </noscript>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not extract noscript when sibling is not an image', async () => {
    const value = html`
      <div>text</div>
      <noscript>
        <img src="real.jpg">
      </noscript>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not extract noscript when it is the first child with no preceding sibling', async () => {
    const value = '<noscript><img src="real.jpg"></noscript>'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should not modify images without lazy attributes', async () => {
    const value = '<img src="already-loaded.jpg" alt="photo">'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should move both data-src and data-srcset on same image', async () => {
    const value = '<img data-src="photo.jpg" data-srcset="small.jpg 300w, large.jpg 600w">'
    const expected = html`
      <img
        data-src="photo.jpg"
        data-srcset="small.jpg 300w, large.jpg 600w"
        src="photo.jpg"
        srcset="small.jpg 300w, large.jpg 600w"
      >
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should prefer data-src over data-original when both present', async () => {
    const value = '<img data-src="preferred.jpg" data-original="fallback.jpg">'
    const expected = html`
      <img
        data-src="preferred.jpg"
        data-original="fallback.jpg"
        src="preferred.jpg"
      >
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should prefer data-orig-file over data-large-file when both present', async () => {
    const value = '<img data-orig-file="orig.jpg" data-large-file="large.jpg">'
    const expected = html`
      <img
        data-orig-file="orig.jpg"
        data-large-file="large.jpg"
        src="orig.jpg"
      >
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should prefer data-src over data-image when both present', async () => {
    const value = '<img data-src="real.jpg" data-image="fallback.jpg">'
    const expected = html`
      <img
        data-src="real.jpg"
        data-image="fallback.jpg"
        src="real.jpg"
      >
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  describe('URL-shape guard', () => {
    it('should not promote a non-URL value like "left"', async () => {
      const value = '<img data-orig="left">'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not promote a numeric flag value like "1"', async () => {
      const value = '<img data-src="1">'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not promote a boolean-string value like "true"', async () => {
      const value = '<img data-src="true">'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should not promote a JSON-object value', async () => {
      const value = '<img data-src=\'{"standard":"photo.jpg","retina":"photo@2x.jpg"}\'>'
      const expected = html`
        <img
          data-src="{&quot;standard&quot;:&quot;photo.jpg&quot;,&quot;retina&quot;:&quot;photo@2x.jpg&quot;}"
        >
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should not promote an empty string', async () => {
      const value = '<img data-src="">'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should fall through to a later attribute when an earlier one is non-URL', async () => {
      const value = '<img data-src="loaded" data-original="real.jpg">'
      const expected = html`
        <img
          data-src="loaded"
          data-original="real.jpg"
          src="real.jpg"
        >
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should accept a relative path with extension', async () => {
      const value = '<img data-src="photos/img.jpg">'
      const expected = '<img data-src="photos/img.jpg" src="photos/img.jpg">'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should accept a data: URI', async () => {
      const value = '<img data-src="data:image/png;base64,iVBORw0KGgo">'
      const expected = html`
        <img
          data-src="data:image/png;base64,iVBORw0KGgo"
          src="data:image/png;base64,iVBORw0KGgo"
        >
      `

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  it('should not extract noscript when sibling is img but noscript has no image', async () => {
    const value = html`
      <img src="x">
      <noscript>just text, no image tag</noscript>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should overwrite existing src with data-src', async () => {
    const value = '<img src="placeholder.gif" data-src="real.jpg">'
    const expected = '<img src="real.jpg" data-src="real.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should drop pixel-sized dimensions of the placeholder when promoting', async () => {
    const value = html`
      <img
        src="data:image/gif;base64,R0lGODlhAQABAAAAACw="
        data-src="photo.jpg"
        width="1"
        height="1"
      >
    `
    const expected = '<img src="photo.jpg" data-src="photo.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should drop pixel-sized style dimensions of the placeholder when promoting', async () => {
    const value = html`
      <img
        src="data:image/gif;base64,R0lGODlhAQABAAAAACw="
        data-src="photo.jpg"
        style="width:1px;height:1px"
      >
    `
    const expected = '<img src="photo.jpg" data-src="photo.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep the other style rules when dropping pixel-sized style dimensions', async () => {
    const value = html`
      <img
        src="data:image/gif;base64,R0lGODlhAQABAAAAACw="
        data-src="photo.jpg"
        style="border:0;width:1px;max-width:100%;height:1px"
      >
    `
    const expected = '<img src="photo.jpg" data-src="photo.jpg" style="border:0;max-width:100%">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep a content-sized style dimension when dropping a pixel-sized one', async () => {
    const value = html`
      <img
        src="data:image/gif;base64,R0lGODlhAQABAAAAACw="
        data-src="photo.jpg"
        style="width:1px;height:600px"
      >
    `
    const expected = '<img src="photo.jpg" data-src="photo.jpg" style="height:600px">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep content-sized dimensions when promoting', async () => {
    const value = '<img data-src="photo.jpg" width="800" height="600">'
    const expected = '<img data-src="photo.jpg" width="800" height="600" src="photo.jpg">'

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep pixel-sized dimensions when there is nothing to promote', async () => {
    const value = '<img src="pixel.gif" width="1" height="1">'

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should handle html with no images', async () => {
    const value = '<p>No images here</p>'

    expect(await transform(value)).toEqualHtml(value)
  })

  describe('lazy srcset attributes', () => {
    it.each(defaultLazySrcsetAttributes)('should promote %s into srcset', async (attribute) => {
      const value = `<img ${attribute}="small.jpg 300w, large.jpg 600w">`
      const expected = `<img ${attribute}="small.jpg 300w, large.jpg 600w" srcset="small.jpg 300w, large.jpg 600w">`

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should prefer data-srcset over data-lazy-srcset when both present', async () => {
      const value = '<img data-srcset="primary.jpg 300w" data-lazy-srcset="fallback.jpg 300w">'
      const expected = html`
        <img
          data-srcset="primary.jpg 300w"
          data-lazy-srcset="fallback.jpg 300w"
          srcset="primary.jpg 300w"
        >
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should skip non-URL srcset values like Cloudinary transform params', async () => {
      const value = '<img data-srcset="w_200,h_200 200w, w_400,h_400 400w">'

      expect(await transform(value)).toEqualHtml(value)
    })

    it('should skip empty srcset values', async () => {
      const value = '<img data-image-srcset="">'

      expect(await transform(value)).toEqualHtml(value)
    })
  })

  describe('source elements', () => {
    it('should promote lazy srcset on a source element', async () => {
      const value = '<picture><source data-srcset="photo.avif" type="image/avif"></picture>'
      const expected = html`
        <picture>
          <source
            data-srcset="photo.avif"
            type="image/avif"
            srcset="photo.avif"
          >
        </picture>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should promote lazy src on a source element', async () => {
      const value = '<video><source data-src="clip.mp4"></video>'
      const expected = '<video><source data-src="clip.mp4" src="clip.mp4"></video>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep the modern source through picture flattening', async () => {
      const value = html`
        <picture>
          <source data-srcset="photo.avif" type="image/avif">
          <img src="photo.jpg">
        </picture>
      `
      // Without the lazy-source promotion, flatten drops the empty-srcset source and
      // this would be src="photo.jpg" with no srcset.
      const expected = '<img src="photo.avif" srcset="photo.avif">'
      const result = await applyDomTransforms(parseHtml(value), [
        fixLazyImages(baseContext),
        flattenPictureElements(baseContext),
      ])

      expect(result).toEqualHtml(expected)
    })
  })

  it('should be idempotent', async () => {
    const value = '<img data-src="photo.jpg">'
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})
