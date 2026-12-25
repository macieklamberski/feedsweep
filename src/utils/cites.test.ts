import { describe, expect, it } from 'bun:test'
import type { CiteResolverResult } from '../types.js'
import { buildCite } from './cites.js'

describe('buildCite', () => {
  describe('happy paths', () => {
    it('should trim every text field', () => {
      const value = {
        provider: 'stub',
        url: ' https://example.com/post ',
        title: '  Page title\n',
        description: ' Preview text ',
        author: ' Author name ',
        publisher: ' example.com ',
        icon: ' https://example.com/i.ico ',
        thumbnail: ' https://example.com/t.jpg ',
      }
      const expected: CiteResolverResult = {
        provider: 'stub',
        url: 'https://example.com/post',
        title: 'Page title',
        description: 'Preview text',
        author: 'Author name',
        publisher: 'example.com',
        icon: 'https://example.com/i.ico',
        thumbnail: 'https://example.com/t.jpg',
      }

      expect(buildCite(value)).toEqual(expected)
    })

    it('should keep non-text fields as they are', () => {
      const value = {
        provider: 'stub',
        url: 'https://example.com/post',
        title: 'Page title',
        kind: 'reply',
      } as const
      const expected = 'reply'
      const kind = buildCite(value)?.kind

      expect(kind).toBe(expected)
    })
  })

  describe('edge cases', () => {
    it('should drop fields that are blank or nullish', () => {
      const value = {
        provider: 'stub',
        url: 'https://example.com/post',
        title: 'Page title',
        description: '   ',
        author: null,
        publisher: undefined,
      }
      const result = buildCite(value)

      expect(result?.description).toBeUndefined()
      expect(result?.author).toBeUndefined()
      expect(result?.publisher).toBeUndefined()
    })

    it('should drop a non-string optional field from a JSON payload', () => {
      const value = JSON.parse(
        '{"provider":"stub","url":"https://example.com/post","title":"Page title","author":42,"thumbnail":["https://example.com/t.jpg"]}',
      )
      const expected: CiteResolverResult = {
        provider: 'stub',
        url: 'https://example.com/post',
        title: 'Page title',
      }

      expect(buildCite(value)).toEqual(expected)
    })

    it('should accept a null url or title from a raw DOM read', () => {
      const value = {
        provider: 'stub',
        url: null,
        title: null,
      }

      expect(buildCite(value)).toBeUndefined()
    })
  })

  describe('sad paths', () => {
    it('should return undefined when the url is missing', () => {
      const value = {
        provider: 'stub',
        title: 'Page title',
      }

      expect(buildCite(value)).toBeUndefined()
    })

    it('should return undefined when the title is missing', () => {
      const value = {
        provider: 'stub',
        url: 'https://example.com/post',
      }

      expect(buildCite(value)).toBeUndefined()
    })

    it('should return undefined when the url or the title is not a string', () => {
      const numericUrl = JSON.parse('{"provider":"stub","url":42,"title":"Page title"}')
      const objectTitle = JSON.parse('{"provider":"stub","url":"https://example.com","title":{}}')

      expect(buildCite(numericUrl)).toBeUndefined()
      expect(buildCite(objectTitle)).toBeUndefined()
    })

    it('should return undefined when the url is a bare hash', () => {
      const value = {
        provider: 'stub',
        url: '#',
        title: 'Page title',
      }

      expect(buildCite(value)).toBeUndefined()
    })

    it('should return undefined when the url is a javascript: link', () => {
      const value = {
        provider: 'stub',
        url: 'javascript:void(0)',
        title: 'Page title',
      }

      expect(buildCite(value)).toBeUndefined()
    })

    it('should return undefined when the url or the title is blank', () => {
      const blankUrl = {
        provider: 'stub',
        url: '  ',
        title: 'Page title',
      }
      const blankTitle = {
        provider: 'stub',
        url: 'https://example.com',
        title: ' ',
      }

      expect(buildCite(blankUrl)).toBeUndefined()
      expect(buildCite(blankTitle)).toBeUndefined()
    })
  })

  describe('a url written wrong', () => {
    it('should cite nothing when the url goes nowhere once repaired', () => {
      const value = {
        provider: 'stub',
        url: '&#35;',
        title: 'Page title',
      }

      expect(buildCite(value)).toBeUndefined()
    })
  })
})
