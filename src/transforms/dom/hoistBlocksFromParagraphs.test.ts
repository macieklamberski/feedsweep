import { describe, expect, it } from 'bun:test'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { hoistBlocksFromParagraphs } from './hoistBlocksFromParagraphs.js'

describeForEachParser('hoistBlocksFromParagraphs', (parseHtml) => {
  // Both parsers close the paragraph themselves when they read `<p><div>`, so the nesting
  // this transform fixes cannot be written as a fixture. It only ever arises after
  // parsing, when a transform swaps an inline element for a block through the DOM API,
  // which enforces no nesting rules. `<i class="marker">` stands in for whatever such a
  // transform matched, and is swapped the same way here.
  const transform = (value: string, tag = 'div') => {
    const document = parseHtml(value)

    for (const marker of document.querySelectorAll('i.marker')) {
      const block = document.createElement(tag)
      block.setAttribute('data-block', '')
      block.textContent = marker.textContent
      marker.replaceWith(block)
    }

    return applyDomTransforms(document, [hoistBlocksFromParagraphs(baseContext)])
  }

  // Moves parsed children into the paragraph through the DOM API, for blocks a marker
  // cannot stand in for, such as an empty embed placeholder.
  const transformParagraph = (children: string) => {
    const document = parseHtml('<p></p>')
    const holder = document.createElement('div')
    holder.innerHTML = children
    document.querySelector('p')?.append(...holder.childNodes)

    return applyDomTransforms(document, [hoistBlocksFromParagraphs(baseContext)])
  }

  describe('happy paths', () => {
    it('should hoist a block out of an otherwise empty paragraph', async () => {
      const value = '<p><i class="marker">Block</i></p>'
      const expected = '<div data-block="">Block</div>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should split the paragraph around the block', async () => {
      const value = '<p>Watch this: <i class="marker">Block</i> and enjoy.</p>'
      const expected = html`
        <p>Watch this: </p>
        <div data-block="">Block</div>
        <p> and enjoy.</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should carry the paragraph attributes onto both halves', async () => {
      const value = html`
        <p
          dir="rtl"
          class="lead"
        >Before <i class="marker">Block</i> after</p>
      `
      const expected = html`
        <p dir="rtl" class="lead">Before </p>
        <div data-block="">Block</div>
        <p dir="rtl" class="lead"> after</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should hoist a block other than a div', async () => {
      const value = '<p>Run <i class="marker">code</i> now</p>'
      const expected = html`
        <p>Run </p>
        <pre data-block="">code</pre>
        <p> now</p>
      `

      expect(await transform(value, 'pre')).toEqualHtml(expected)
    })

    it('should split every paragraph holding a block', async () => {
      const value = html`
        <p>One <i class="marker">A</i> end</p>
        <p>Two <i class="marker">B</i> end</p>
      `
      const expected = html`
        <p>One </p>
        <div data-block="">A</div>
        <p> end</p>
        <p>Two </p>
        <div data-block="">B</div>
        <p> end</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('inline ancestors', () => {
    it('should split through an inline ancestor without keeping its husk', async () => {
      const value = '<p>Before <em>emphasised <i class="marker">Block</i> after</em>.</p>'
      const expected = html`
        <p>Before <em>emphasised </em>
        </p>
        <div data-block="">Block</div>
        <p>
          <em> after</em>.</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should drop an inline wrapper the block emptied', async () => {
      const value = '<p>Before <em><i class="marker">Block</i></em> after.</p>'
      const expected = html`
        <p>Before </p>
        <div data-block="">Block</div>
        <p> after.</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should walk husk removal up through nested emptied wrappers', async () => {
      const value = '<p>Before <em><span><i class="marker">Block</i></span></em> after.</p>'
      const expected = html`
        <p>Before </p>
        <div data-block="">Block</div>
        <p> after.</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('media players', () => {
    it('should lift a video whose fallback holds a block out whole', async () => {
      const value = html`
        <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
        </video>
      `
      const expected = html`
        <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
        </video>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should keep the rest of the fallback in the video', async () => {
      const value = html`
        <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
          <a href="https://example.com/clip.mp4">Download</a>
        </video>
      `
      const expected = html`
        <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
          <a href="https://example.com/clip.mp4">Download</a>
        </video>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should lift an audio whose fallback holds a link and a block', async () => {
      const value = html`
        <audio controls>
          <source src="https://example.com/track.mp3">
          <a href="https://example.com/track.mp3">Download</a>
          <p>Your browser does not support audio.</p>
        </audio>
      `
      const expected = html`
        <audio controls>
          <source src="https://example.com/track.mp3">
          <a href="https://example.com/track.mp3">Download</a>
          <p>Your browser does not support audio.</p>
        </audio>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should split the paragraph around a player mid-sentence', async () => {
      const value = html`
        Watch this <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
        </video> before reading on.
      `
      const expected = html`
        <p>Watch this </p>
        <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
        </video>
        <p> before reading on.</p>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should keep the sources that follow the fallback in the video', async () => {
      const value = html`
        <video controls>
          <p>Fallback first</p>
          <source src="https://example.com/clip.mp4">
        </video>
      `
      const expected = html`
        <video controls>
          <p>Fallback first</p>
          <source src="https://example.com/clip.mp4">
        </video>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    // Linkedom nests what follows an unclosed <audio> in a source paragraph inside the player.
    it('should lift an unclosed audio with what it holds', async () => {
      const value = html`
        <audio controls>
          <source src="https://example.com/track.mp3">
          <p>Subscribe here</p>
      `
      const expected = html`
        <audio controls>
          <source src="https://example.com/track.mp3">
          <p>Subscribe here</p>
        </audio>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should lift an object whose fallback holds a block out whole', async () => {
      const value = html`
        <object data="https://example.com/movie.swf">
          <param name="movie" value="https://example.com/movie.swf">
          <p>Flash is missing</p>
          <param name="quality" value="high">
        </object>
      `
      const expected = html`
        <object data="https://example.com/movie.swf">
          <param name="movie" value="https://example.com/movie.swf">
          <p>Flash is missing</p>
          <param name="quality" value="high">
        </object>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should lift the outer object of a nested pair', async () => {
      const value = html`
        <object classid="clsid:d27cdb6e-ae6d-11cf-96b8-444553540000">
          <param name="movie" value="https://example.com/movie.swf">
          <object data="https://example.com/movie.swf">
            <p>Flash is missing</p>
          </object>
        </object>
      `
      const expected = html`
        <object classid="clsid:d27cdb6e-ae6d-11cf-96b8-444553540000">
          <param name="movie" value="https://example.com/movie.swf">
          <object data="https://example.com/movie.swf">
            <p>Flash is missing</p>
          </object>
        </object>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should lift the link around a player along with it', async () => {
      const value =
        '<a href="https://example.com/clip"> <video controls><source src="https://example.com/clip.mp4"><p>No video</p></video> </a>'
      const expected =
        '<a href="https://example.com/clip"> <video controls><source src="https://example.com/clip.mp4"><p>No video</p></video> </a>'

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should lift every wrapper that holds only the player', async () => {
      const value = html`
        <a href="https://example.com/clip">
          <span>
            <video controls>
              <source src="https://example.com/clip.mp4">
              <p>No video</p>
            </video>
          </span>
        </a>
      `
      const expected = html`
        <a href="https://example.com/clip">
          <span>
            <video controls>
              <source src="https://example.com/clip.mp4">
              <p>No video</p>
            </video>
          </span>
        </a>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should leave a link that holds more than the player behind', async () => {
      const value = html`
        <a href="https://example.com/clip">Watch <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
        </video></a>
      `
      const expected = html`
        <p>
          <a href="https://example.com/clip">Watch </a>
        </p>
        <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
        </video>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should lift two players from one paragraph', async () => {
      const value = html`
        <video controls>
          <source src="https://example.com/one.mp4">
          <p>No video</p>
        </video>
        <video controls>
          <source src="https://example.com/two.mp4">
          <p>No video</p>
        </video>
      `
      const expected = html`
        <video controls>
          <source src="https://example.com/one.mp4">
          <p>No video</p>
        </video>
        <video controls>
          <source src="https://example.com/two.mp4">
          <p>No video</p>
        </video>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should leave a player whose fallback holds no block in its paragraph', async () => {
      const value = html`
        <p>Intro <video controls>
          <source src="https://example.com/clip.mp4">No video</video> outro</p>
      `
      const expected = html`
        <p>Intro <video controls>
          <source src="https://example.com/clip.mp4">No video</video> outro</p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })
  })

  describe('forms', () => {
    it('should hoist a form holding only blocks whole', async () => {
      const value = html`
        Before
        <form action="https://example.com/login">
          <input type="hidden" name="x" value="1">
          <p>Enter your password:</p>
          <p><input type="password" name="pwd"> <input type="submit" value="Enter"></p>
        </form>
        after
      `
      const expected = html`
        <p>Before </p>
        <form action="https://example.com/login">
          <input type="hidden" name="x" value="1">
          <p>Enter your password:</p>
          <p><input type="password" name="pwd"> <input type="submit" value="Enter"></p>
        </form>
        <p> after</p>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should hoist a form holding only inline controls', async () => {
      const value = html`
        Before
        <form action="https://example.com/search">
          <label>Search <input type="search" name="q"></label>
          <button>Go</button>
        </form>
        after
      `
      const expected = html`
        <p>Before </p>
        <form action="https://example.com/search">
          <label>Search <input type="search" name="q"></label>
          <button>Go</button>
        </form>
        <p> after</p>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should hoist a form with text before and controls after its block whole', async () => {
      const value = html`
        Before
        <form action="https://example.com/contact">
          Leave a note:
          <p><textarea name="note"></textarea></p>
          <input type="submit" value="Send">
        </form>
        after
      `
      const expected = html`
        <p>Before </p>
        <form action="https://example.com/contact">
          Leave a note:
          <p><textarea name="note"></textarea></p>
          <input type="submit" value="Send">
        </form>
        <p> after</p>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should hoist a form with text beside its divs whole', async () => {
      const value = html`
        Before
        <form action="https://example.com/subscribe">
          Get updates by email.
          <div><input type="email" name="email"></div>
          <div><input type="submit" value="Subscribe"></div>
        </form>
        after
      `
      const expected = html`
        <p>Before </p>
        <form action="https://example.com/subscribe">
          Get updates by email.
          <div><input type="email" name="email"></div>
          <div><input type="submit" value="Subscribe"></div>
        </form>
        <p> after</p>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })
  })

  describe('blocks that close a paragraph', () => {
    const paragraphClosers = ['dir', 'hgroup', 'listing', 'menu', 'plaintext', 'search', 'xmp']

    it.each(paragraphClosers)('should hoist a %s out of its paragraph', async (tag) => {
      const value = '<p>Before <i class="marker">Block</i> after</p>'
      const expected = `<p>Before </p><${tag} data-block="">Block</${tag}><p> after</p>`

      expect(await transform(value, tag)).toEqualHtml(expected)
    })

    it('should lift a figure out of a closed dialog', async () => {
      const value = html`
        <dialog class="modal">
          <button autofocus>Close</button>
          <figure><img src="https://example.com/screen.jpg" alt="Home screen"></figure>
        </dialog>
      `
      const document = parseHtml(await transformParagraph(value))
      const dialog = document.querySelector('img')?.closest('dialog')

      expect(dialog).toBeNull()
    })
  })

  describe('edge cases', () => {
    it('should leave a block outside any paragraph alone', async () => {
      const value = '<div><i class="marker">Block</i></div>'
      const expected = '<div><div data-block="">Block</div></div>'

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should drop the trailing half when nothing renderable follows', async () => {
      const value = '<p>Watch this: <i class="marker">Block</i> </p>'
      const expected = html`
        <p>Watch this: </p>
        <div data-block="">Block</div>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    it('should keep a trailing half holding only media', async () => {
      const value = '<p>Before <i class="marker">Block</i> <img src="a.jpg"></p>'
      const expected = html`
        <p>Before </p>
        <div data-block="">Block</div>
        <p> <img src="a.jpg">
        </p>
      `

      expect(await transform(value)).toEqualHtml(expected)
    })

    // Both blocks match the selector, so the inner one gets its turn after the outer has
    // already carried it out of the paragraph.
    it('should hoist a block holding another block only once', async () => {
      const value = '<p>Before <i class="marker">Block</i> after</p>'
      const document = parseHtml(value)
      const marker = document.querySelector('i.marker')

      if (!marker) {
        throw new Error('Missing marker')
      }

      const outer = document.createElement('div')
      outer.setAttribute('data-block', '')
      outer.innerHTML = '<div data-inner="">Inner</div>'
      marker.replaceWith(outer)

      const expected = html`
        <p>Before </p>
        <div data-block="">
          <div data-inner="">Inner</div>
        </div>
        <p> after</p>
      `
      const result = await applyDomTransforms(document, [hoistBlocksFromParagraphs(baseContext)])

      expect(result).toEqualHtml(expected)
    })

    it('should keep an empty placeholder that follows another', async () => {
      const value = html`
        <div data-embed-src="https://www.youtube.com/embed/abc123"></div>
        <div data-embed-src="https://www.youtube.com/embed/def456"></div>
      `
      const expected = html`
        <div data-embed-src="https://www.youtube.com/embed/abc123"></div>
        <div data-embed-src="https://www.youtube.com/embed/def456"></div>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should keep an empty placeholder that follows a block with text', async () => {
      const value = html`
        <center>Subscribe</center>
        <div data-embed-src="https://www.youtube.com/embed/abc123"></div>
      `
      const expected = html`
        <center>Subscribe</center>
        <div data-embed-src="https://www.youtube.com/embed/abc123"></div>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should keep a block other than a div that follows an empty placeholder', async () => {
      const value = 'Intro <div data-embed-src="https://www.youtube.com/embed/abc123"></div><hr>'
      const expected = html`
        <p>Intro </p>
        <div data-embed-src="https://www.youtube.com/embed/abc123"></div>
        <hr>
      `

      expect(await transformParagraph(value)).toEqualHtml(expected)
    })

    it('should be idempotent', async () => {
      const value = '<p>Intro <i class="marker">Block</i> outro</p>'
      const once = await transform(value)
      const twice = await applyDomTransforms(parseHtml(once), [
        hoistBlocksFromParagraphs(baseContext),
      ])

      expect(twice).toEqualHtml(once)
    })

    it('should be idempotent with an empty placeholder in the trailing half', async () => {
      const value = html`
        <div data-embed-src="https://www.youtube.com/embed/abc123"></div>
        <div data-embed-src="https://www.youtube.com/embed/def456"></div>
      `
      const once = await transformParagraph(value)
      const twice = await applyDomTransforms(parseHtml(once), [
        hoistBlocksFromParagraphs(baseContext),
      ])

      expect(twice).toEqualHtml(once)
    })

    it('should be idempotent with a player lifted out', async () => {
      const value = html`
        Watch this <video controls>
          <source src="https://example.com/clip.mp4">
          <p>No video</p>
        </video> before reading on.
      `
      const once = await transformParagraph(value)
      const twice = await applyDomTransforms(parseHtml(once), [
        hoistBlocksFromParagraphs(baseContext),
      ])

      expect(twice).toEqualHtml(once)
    })
  })
})
