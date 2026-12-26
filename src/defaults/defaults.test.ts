import { describe, expect, it } from 'bun:test'
import { parseHtml } from '../parsers/linkedom.js'
import { linkifyPodomaticPlaylists } from '../transforms/dom/linkifyPodomaticPlaylists.js'
import { unwrapWpcomWidgetFrames } from '../transforms/dom/unwrapWpcomWidgetFrames.js'
import {
  createCitePlaceholder,
  createEmbedPlaceholder,
  createMediaElement,
} from '../utils/widgets.js'
import { defaultFieldCleaners } from './cleaners.js'
import { defaultEmbedRenderHints } from './hints.js'
import { defaultWidgetResolvers } from './resolvers.js'
import { defaultNonContentSelectors } from './selectors.js'
import { defaultStandardDomTransforms } from './transforms.js'

describe('defaults', () => {
  // convertWidgets hands every resolver the same document, in registration order, with
  // the earlier replacements already applied, so a resolver has to stay off the others'
  // toes. The next two tests pin the two ways one could tread on another.

  // Claiming a placeholder an earlier resolver already produced: that converts finished
  // work a second time, and the transform stops being idempotent.
  it('should not match a cite placeholder with any resolver selector', () => {
    const document = parseHtml('<div></div>')
    const placeholder = createCitePlaceholder(document, {
      provider: 'stub',
      url: 'https://example.com/post',
      title: 'Title',
      description: 'Description',
      caption: 'Caption',
      author: 'Author',
      publisher: 'Publisher',
      date: '2026-01-01T00:00:00.000Z',
      icon: 'https://example.com/icon.png',
      thumbnail: 'https://example.com/thumb.jpg',
      kind: 'bookmark',
    })
    // The placeholder is matched both on its own and wrapped, since the pipeline leaves it
    // nested inside whatever contained the card it replaced.
    const wrapper = document.createElement('div')
    wrapper.appendChild(placeholder)
    document.body.appendChild(wrapper)

    const matched = defaultWidgetResolvers
      .filter((resolver) => document.querySelectorAll(resolver.selector).length > 0)
      .map((resolver) => resolver.selector)

    expect(matched).toHaveLength(0)
  })

  // The same for what convertWidgets itself writes: a later resolver claiming an embed
  // placeholder, a minted player or a linked chart image would convert finished work twice.
  it('should not match an embed placeholder, a minted player or a linked image', () => {
    const document = parseHtml('<div></div>')
    const outputs = [
      createEmbedPlaceholder(document, {
        provider: 'youtube',
        id: 'SeDnERmDjms',
        src: 'https://www.youtube.com/embed/SeDnERmDjms',
        url: 'https://www.youtube.com/watch?v=SeDnERmDjms',
        thumbnail: 'https://i.ytimg.com/vi/SeDnERmDjms/hqdefault.jpg',
        ratio: '16/9',
      }),
      createEmbedPlaceholder(document, {
        provider: 'vimeo',
        id: '76979871',
        src: 'https://player.vimeo.com/video/76979871',
        url: 'https://vimeo.com/76979871',
      }),
      createMediaElement(document, { tag: 'video', src: 'https://example.com/clip.mp4' }),
    ]
    const link = document.createElement('a')
    link.setAttribute('href', 'https://datawrapper.dwcdn.net/5AYa4/')
    const image = document.createElement('img')
    image.setAttribute('src', 'https://datawrapper.dwcdn.net/5AYa4/full.png')
    link.appendChild(image)
    outputs.push(link)

    for (const output of outputs) {
      const wrapper = document.createElement('div')
      wrapper.appendChild(output)
      document.body.appendChild(wrapper)
    }

    const matched = defaultWidgetResolvers
      .filter((resolver) => document.querySelectorAll(resolver.selector).length > 0)
      .map((resolver) => resolver.selector)

    expect(matched).toHaveLength(0)
  })

  // Claiming a selector another resolver already owns: the later one only ever sees the
  // cards the first declined, so it looks registered while never really firing. Cite-only:
  // the url-keyed embed resolvers share the generic iframe selector on purpose.
  it('should not register the same cite selector twice', () => {
    const selectors = defaultWidgetResolvers
      .filter((resolver) => resolver.kind === 'cite')
      .map((resolver) => resolver.selector)
    const duplicates = selectors.filter((selector, index) => {
      return selectors.indexOf(selector) !== index
    })

    expect(duplicates).toHaveLength(0)
  })

  // stripNonContentElements runs before the embed and cite transforms, so a selector
  // registered in both lists is always stripped and its resolver can never fire.
  it('should not list any resolver selector as a non-content selector', () => {
    const resolverSelectors = defaultWidgetResolvers
      .flatMap((resolver) => resolver.selector.split(','))
      .map((selector) => selector.trim())
    const overlap = resolverSelectors.filter((selector) => {
      return defaultNonContentSelectors.includes(selector)
    })

    expect(overlap).toHaveLength(0)
  })
})

describe('defaultEmbedRenderHints', () => {
  it('should name each provider once', () => {
    const providers = defaultEmbedRenderHints.map((hint) => hint.provider)

    expect(new Set(providers).size).toBe(providers.length)
  })

  // A hint with nothing in it would register a provider and change nothing for a reader.
  it.each(defaultEmbedRenderHints)(
    'should give $provider something a reader can act on',
    (hint) => {
      const action =
        hint.params ?? hint.autoplayParams ?? hint.sizeParams ?? hint.requestPlay ?? hint.readHeight

      expect(action).toBeDefined()
    },
  )

  // A reader compares `event.origin` with it by equality, so a path or a trailing slash
  // would never match.
  it.each(defaultEmbedRenderHints.filter((hint) => hint.origin))(
    'should state the $provider origin as a bare origin',
    (hint) => {
      const origin = hint.origin ?? ''

      expect(new URL(origin).origin).toBe(origin)
    },
  )

  // A ready signal is only worth reading for a request that waits on it.
  it.each(defaultEmbedRenderHints.filter((hint) => hint.isReady))(
    'should have a $provider play request to send once ready',
    (hint) => {
      expect(hint.requestPlay).toBeDefined()
    },
  )

  it.each(defaultEmbedRenderHints.filter((hint) => hint.requestHeight !== undefined))(
    'should read the answer to the $provider height request',
    (hint) => {
      expect(hint.readHeight).toBeDefined()
    },
  )
})

describe('defaultFieldCleaners', () => {
  it.each(defaultFieldCleaners)(
    'should give the $provider $field entry a pattern to apply',
    (cleaner) => {
      expect(cleaner.drop ?? cleaner.strip).toBeDefined()
    },
  )

  // A drop is a verdict on the whole value. Unanchored, `^kaltura player` would also drop a
  // video named after the player, and no fixture would notice.
  it.each(defaultFieldCleaners.filter((cleaner) => cleaner.drop instanceof RegExp))(
    'should anchor the $provider $field drop at both ends',
    (cleaner) => {
      const source = cleaner.drop instanceof RegExp ? cleaner.drop.source : ''

      expect(source.startsWith('^')).toBe(true)
      expect(source.endsWith('$')).toBe(true)
    },
  )

  // The value is lowercased before a regex sees it, so an uppercase letter in one never matches.
  it.each(defaultFieldCleaners.filter((cleaner) => cleaner.drop instanceof RegExp))(
    'should write the $provider $field drop in lowercase',
    (cleaner) => {
      const source = cleaner.drop instanceof RegExp ? cleaner.drop.source : ''

      expect(source).toBe(source.toLowerCase())
    },
  )
})

describe('defaultStandardDomTransforms', () => {
  // A Podomatic playlist player reaches feeds inside a WordPress.com widget frame, so the
  // linkify step only sees it once the frame is rebuilt into the Flash object.
  it('should run linkifyPodomaticPlaylists after unwrapWpcomWidgetFrames', () => {
    const unwrapIndex = defaultStandardDomTransforms.indexOf(unwrapWpcomWidgetFrames)
    const linkifyIndex = defaultStandardDomTransforms.indexOf(linkifyPodomaticPlaylists)

    expect(unwrapIndex).toBeGreaterThan(-1)
    expect(linkifyIndex).toBeGreaterThan(unwrapIndex)
  })
})
