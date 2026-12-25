import { describe, expect, it } from 'bun:test'
import type { CiteResolverResult } from '../types.js'
import { describeForEachParser, html, resolverExtractor } from '../utils/tests.js'
import { ghostCiteResolver } from './ghost.js'

describeForEachParser('ghostCiteResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, ghostCiteResolver)

  describe('happy paths', () => {
    // The author and publisher classes are reversed on purpose: Ghost's renderer puts
    // the publisher in .kg-bookmark-author and the author in .kg-bookmark-publisher.
    it('should extract all fields from a complete card', async () => {
      const value = html`
        <figure class="kg-card kg-bookmark-card">
          <a class="kg-bookmark-container" href="https://example.com/post">
            <div class="kg-bookmark-content">
              <div class="kg-bookmark-title">Post title</div>
              <div class="kg-bookmark-description">Preview text</div>
              <div class="kg-bookmark-metadata">
                <img class="kg-bookmark-icon" src="https://example.com/favicon.ico" alt="" />
                <span class="kg-bookmark-author">Publisher name</span>
                <span class="kg-bookmark-publisher">Author name</span>
              </div>
            </div>
            <div class="kg-bookmark-thumbnail">
              <img src="https://example.com/og-image.jpg" />
            </div>
          </a>
        </figure>
      `
      const expected: CiteResolverResult = {
        provider: 'ghost',
        url: 'https://example.com/post',
        title: 'Post title',
        description: 'Preview text',
        author: 'Author name',
        publisher: 'Publisher name',
        icon: 'https://example.com/favicon.ico',
        thumbnail: 'https://example.com/og-image.jpg',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should leave optional fields undefined when only title and href are present', async () => {
      const value = html`
        <figure class="kg-card kg-bookmark-card">
          <a class="kg-bookmark-container" href="https://example.com/post">
            <div class="kg-bookmark-content">
              <div class="kg-bookmark-title">Post title</div>
            </div>
          </a>
        </figure>
      `
      const expected: CiteResolverResult = {
        provider: 'ghost',
        url: 'https://example.com/post',
        title: 'Post title',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should map the figcaption to the caption field', async () => {
      const value = html`
        <figure class="kg-card kg-bookmark-card">
          <a class="kg-bookmark-container" href="https://example.com/post">
            <div class="kg-bookmark-content">
              <div class="kg-bookmark-title">Post title</div>
              <div class="kg-bookmark-description">Preview text</div>
            </div>
          </a>
          <figcaption>My note about why this link matters</figcaption>
        </figure>
      `
      const expected: CiteResolverResult = {
        provider: 'ghost',
        url: 'https://example.com/post',
        title: 'Post title',
        description: 'Preview text',
        caption: 'My note about why this link matters',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // Ghost >= 5.87 tidies bookmark cards in its RSS pipeline: icon, thumbnail and
    // metadata are removed and the description is wrapped in <small>.
    it('should extract the slimmed RSS card shape', async () => {
      const value = html`
        <figure class="kg-card kg-bookmark-card">
          <a class="kg-bookmark-container" href="https://example.com/post">
            <div class="kg-bookmark-content">
              <div class="kg-bookmark-title">Post title</div>
              <div class="kg-bookmark-description">
                <small>Preview text</small>
              </div>
            </div>
          </a>
        </figure>
      `
      const expected: CiteResolverResult = {
        provider: 'ghost',
        url: 'https://example.com/post',
        title: 'Post title',
        description: 'Preview text',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('edge cases', () => {
    it('should return undefined when href is missing', async () => {
      const value = html`
        <figure class="kg-card kg-bookmark-card">
          <a class="kg-bookmark-container">
            <div class="kg-bookmark-title">Post title</div>
          </a>
        </figure>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should return undefined when title is missing', async () => {
      const value = html`
        <figure class="kg-card kg-bookmark-card">
          <a class="kg-bookmark-container" href="https://example.com/post">
            <div class="kg-bookmark-content"></div>
          </a>
        </figure>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })
})
