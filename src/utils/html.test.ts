import { describe, expect, it } from 'bun:test'
import { isEscapedHtmlFragment } from './html.js'

describe('isEscapedHtmlFragment', () => {
  it('should accept an element with its close', () => {
    const value = '<p>Release notes</p>'

    expect(isEscapedHtmlFragment(value)).toBe(true)
  })

  it('should accept whitespace around the fragment', () => {
    const value = '\n  <p>Release notes</p>\n'

    expect(isEscapedHtmlFragment(value)).toBe(true)
  })

  it('should accept two void elements without a close', () => {
    const value = '<img src="photo.jpg"><br>'

    expect(isEscapedHtmlFragment(value)).toBe(true)
  })

  it('should accept a mixed-case SVG element', () => {
    const value = '<clipPath id="logo"></clipPath>'

    expect(isEscapedHtmlFragment(value)).toBe(true)
  })

  it('should accept a MathML element', () => {
    const value = '<mfrac><mn>1</mn><mn>2</mn></mfrac>'

    expect(isEscapedHtmlFragment(value)).toBe(true)
  })

  it('should accept a custom element', () => {
    const value = '<lite-youtube videoid="dQw4w9WgXcQ"></lite-youtube>'

    expect(isEscapedHtmlFragment(value)).toBe(true)
  })

  it('should reject one tag without a close', () => {
    const value = '<video>'

    expect(isEscapedHtmlFragment(value)).toBe(false)
  })

  it('should reject a stray close', () => {
    const value = '</code>'

    expect(isEscapedHtmlFragment(value)).toBe(false)
  })

  it('should reject text before the first tag', () => {
    const value = 'Use <b>bold</b>'

    expect(isEscapedHtmlFragment(value)).toBe(false)
  })

  it('should reject text after the last tag', () => {
    const value = '<b>Bold</b> is a tag'

    expect(isEscapedHtmlFragment(value)).toBe(false)
  })

  it('should reject a tag name that is no element', () => {
    const value = '<dependency><groupId>org.example</groupId></dependency>'

    expect(isEscapedHtmlFragment(value)).toBe(false)
  })

  it('should reject a fragment with one unknown tag among real ones', () => {
    const value = '<p>Connect to <host></p>'

    expect(isEscapedHtmlFragment(value)).toBe(false)
  })

  it('should reject an empty string', () => {
    const value = ''

    expect(isEscapedHtmlFragment(value)).toBe(false)
  })
})
