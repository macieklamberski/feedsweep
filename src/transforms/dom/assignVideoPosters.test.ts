import { expect, it } from 'bun:test'
import { tidyContent } from '../../tidy.js'
import type { TransformContext } from '../../types.js'
import { baseContext, describeForEachParser, html } from '../../utils/tests.js'
import { applyDomTransforms } from '../../utils/transforms.js'
import { assignVideoPosters } from './assignVideoPosters.js'

describeForEachParser('assignVideoPosters', (parseHtml) => {
  const transform = (value: string, context: TransformContext = baseContext) => {
    return applyDomTransforms(parseHtml(value), [assignVideoPosters(context)])
  }

  const withCleaner: TransformContext = {
    ...baseContext,
    cleanUrlFn: (url) => url.split('?')[0] ?? url,
  }

  it('should replace the resolver thumbnail with the publisher inline poster', async () => {
    const value = html`
      <img src="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg">
      <div
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
      ></div>
    `
    const expected = html`
      <div
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should clean a thumbnail moved onto an embed with the provided cleanUrlFn', async () => {
    const value = html`
      <img src="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg?utm_source=feed">
      <div data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"></div>
    `
    const expected = html`
      <div
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ></div>
    `

    expect(await transform(value, withCleaner)).toEqualHtml(expected)
  })

  it('should leave the image in place when the cleanUrlFn answers with nothing', async () => {
    const value = html`
      <img src="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg">
      <div data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"></div>
    `
    const context: TransformContext = {
      ...baseContext,
      cleanUrlFn: () => '',
      matchUrlFn: (url) => url,
    }

    expect(await transform(value, context)).toEqualHtml(value)
  })

  it('should clean a poster moved onto a video with the provided cleanUrlFn', async () => {
    const value = html`
      <video src="https://example.com/clip.mp4"></video>
      <img src="https://example.com/poster.jpg?utm_source=feed" data-enclosure="">
    `
    const expected = html`
      <video src="https://example.com/clip.mp4" poster="https://example.com/poster.jpg"></video>
    `

    expect(await transform(value, withCleaner)).toEqualHtml(expected)
  })

  it('should keep a feed-defined thumbnail over an inline poster', async () => {
    const value = html`
      <img src="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg">
      <div data-enclosure data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ" data-embed-thumbnail="https://feed.example.com/thumb.jpg"></div>
    `
    const expected = html`
      <div
        data-enclosure=""
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://feed.example.com/thumb.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should move an inline poster onto an embed that has no thumbnail', async () => {
    const value = html`
      <img src="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg">
      <div data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"></div>
    `
    const expected = html`
      <div
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should move an image enclosure onto the embed on a video-led item', async () => {
    const value = html`
      <img src="https://media.beehiiv.com/uploads/poster.png" data-enclosure="">
      <div data-embed-src="https://cdn.jwplayer.com/players/abc123.html"></div>
    `
    const expected = html`
      <div
        data-embed-src="https://cdn.jwplayer.com/players/abc123.html"
        data-embed-thumbnail="https://media.beehiiv.com/uploads/poster.png"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  // Each host a video-led item's placeholder can point at, from a lab player url.
  const videoHostSrcs = [
    'https://www.youtube.com/embed/SeDnERmDjms',
    'https://www.dailymotion.com/embed/video/x4mo9k5',
    'https://fast.wistia.net/embed/iframe/y2oc2r9hkp',
    'https://videopress.com/embed/gRb7trlt',
    'https://players.brightcove.net/6178286496001/default_default/index.html?videoId=6278923408001',
    'https://streamable.com/e/qun2ij',
    'https://rutube.ru/play/embed/f71daf234032934e3416a900ff90a9fc',
    'https://vk.ru/video_ext.php?oid=-43425075&id=456239028',
    'https://www.nbcnews.com/news/embedded-video/mmvo265959493641',
    'https://www.today.com/today/embedded-video/mmvo265460805743',
    'https://www.youtube.com/embed/videoseries?list=PLIoqMTM7qDWolqxEiNIX4rVLa8lAqT10_',
    'https://www.youtube.com/embed?listType=user_uploads&list=praeventionstag',
    'https://vimeo.com/showcase/9876543/embed',
    'https://vimeo.com/event/1234567/embed',
  ]

  it.each(videoHostSrcs)('should move an image enclosure onto a player on %s', async (src) => {
    const value = html`
      <img src="https://media.beehiiv.com/uploads/poster.png" data-enclosure="">
      <div data-embed-src="${src}"></div>
    `
    const expected = html`
      <div
        data-embed-src="${src}"
        data-embed-thumbnail="https://media.beehiiv.com/uploads/poster.png"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  // Lab YouTube ids carry both punctuation marks the id alphabet allows.
  const punctuatedVideoIds = ['Ld9q4HFv-2w', 'h41Rrk_6rzs']

  it.each(punctuatedVideoIds)('should move an inline poster onto the embed of %s', async (id) => {
    const value = html`
      <img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg">
      <div data-embed-id="${id}" data-embed-src="https://www.youtube.com/embed/${id}"></div>
    `
    const expected = html`
      <div
        data-embed-id="${id}"
        data-embed-src="https://www.youtube.com/embed/${id}"
        data-embed-thumbnail="https://i.ytimg.com/vi/${id}/hqdefault.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep an image enclosure when the item has an inline image of its own', async () => {
    const value = html`
      <img src="https://example.com/poster.png" data-enclosure="">
      <img src="https://example.com/content.jpg">
      <div data-embed-src="https://cdn.jwplayer.com/players/abc123.html"></div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave a standalone enclosure image when there is no video', async () => {
    const value = html`
      <img src="https://example.com/poster.png" data-enclosure="">
      <p>Just text.</p>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave a frame that names a video host only in its query', async () => {
    const value = html`
      <img src="https://example.com/files/news/infobrief.jpg" data-enclosure="">
      <div data-embed-src="https://example.com/cookiebar/block/de/6?redirect=https%3A%2F%2Fwww.youtube.com%2Fembed%2FSeDnERmDjms"></div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave a self-hosted player whose path names a video vendor', async () => {
    const value = html`
      <img src="https://example.com/site/artic/imag/foto_1.jpg" data-enclosure="">
      <div data-embed-src="https://example.com/noticias/js-local/jwplayer7/7.8.2/embed/?src=multimedia_audio1.mp3"></div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should move an image enclosure onto a VideoPress player as its resolver mints it', async () => {
    const value = html`
      <img src="https://media.beehiiv.com/uploads/poster.png" data-enclosure="">
      <div data-embed-src="https://video.wordpress.com/embed/gRb7trlt"></div>
    `
    const expected = html`
      <div
        data-embed-src="https://video.wordpress.com/embed/gRb7trlt"
        data-embed-thumbnail="https://media.beehiiv.com/uploads/poster.png"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should leave a YouTube live chat frame that is not a player', async () => {
    const value = html`
      <img src="https://media.beehiiv.com/uploads/poster.png" data-enclosure="">
      <div data-embed-src="https://www.youtube.com/live_chat?v=SeDnERmDjms&embed_domain=example.com"></div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should leave a VK widget that is not a player', async () => {
    const value = html`
      <img src="https://media.beehiiv.com/uploads/poster.png" data-enclosure="">
      <div data-embed-src="https://vk.ru/widget_post.php?owner_id=-1&post_id=2"></div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should remove the figure of a captioned enclosure image it matches to an embed', async () => {
    const value = html`
      <figure>
        <img src="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg" data-enclosure="">
        <figcaption>The harbour at dawn.</figcaption>
      </figure>
      <div data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"></div>
    `
    const expected = html`
      <div
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should remove the figure of a captioned enclosure image it moves to the poster', async () => {
    const value = html`
      <figure>
        <img src="https://example.com/poster.png" data-enclosure="">
        <figcaption>The harbour at dawn.</figcaption>
      </figure>
      <video>
        <source src="https://example.com/clip.mp4">
      </video>
    `
    const expected = html`
      <video poster="https://example.com/poster.png">
        <source src="https://example.com/clip.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should set the poster on a native video and remove the enclosure image', async () => {
    const value = html`
      <img src="https://example.com/poster.png" data-enclosure="">
      <video>
        <source src="https://example.com/clip.mp4">
      </video>
    `
    const expected = html`
      <video poster="https://example.com/poster.png">
        <source src="https://example.com/clip.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should drop an image enclosure that is the video poster under a resize query', async () => {
    // Constructed: the same picture as the poster, with a CDN format query.
    const value = html`
      <img
        src="https://example.org/images/poster.jpg?tr=f-jpeg"
        data-enclosure=""
      >
      <video
        poster="https://example.org/images/poster.jpg"
        src="https://example.org/videos/clip.mp4"
      ></video>
    `
    const expected = html`
      <video
        poster="https://example.org/images/poster.jpg"
        src="https://example.org/videos/clip.mp4"
      ></video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should move only the first image enclosure onto the poster and keep the rest', async () => {
    const value = html`
      <video
        data-enclosure=""
        controls
        src="https://example.org/files/original/3804f8c681d45a5bc6e8fbfab6c0a2cc.mp4"
      ></video>
      <img
        data-enclosure=""
        src="https://example.org/files/original/44bc4331f3f615ae446637439c0fb89c.png"
      >
      <img
        data-enclosure=""
        src="https://example.org/files/original/5ac6d68ad69a2ad0012d9e1175520c22.JPG"
      >
      <img
        data-enclosure=""
        src="https://example.org/files/original/160ab58125cf1443da70aeaa1a53e93a.JPG"
      >
    `
    const expected = html`
      <video
        data-enclosure=""
        controls
        src="https://example.org/files/original/3804f8c681d45a5bc6e8fbfab6c0a2cc.mp4"
        poster="https://example.org/files/original/44bc4331f3f615ae446637439c0fb89c.png"
      ></video>
      <img src="https://example.org/files/original/5ac6d68ad69a2ad0012d9e1175520c22.JPG">
      <img src="https://example.org/files/original/160ab58125cf1443da70aeaa1a53e93a.JPG">
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should move no remaining image enclosure onto the poster on a repeat run', async () => {
    const value = html`
      <video
        data-enclosure=""
        controls
        src="https://example.org/files/original/3804f8c681d45a5bc6e8fbfab6c0a2cc.mp4"
      ></video>
      <img
        data-enclosure=""
        src="https://example.org/files/original/44bc4331f3f615ae446637439c0fb89c.png"
      >
      <img
        data-enclosure=""
        src="https://example.org/files/original/5ac6d68ad69a2ad0012d9e1175520c22.JPG"
      >
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })

  it('should keep an unrelated image that is not a video poster', async () => {
    const value = html`
      <img src="https://example.com/photo.jpg">
      <div data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"></div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should move an inline image named after the video file onto its poster', async () => {
    const value = html`
      <img src="https://example.org/uploads/com-sona-150x150.png">
      <video>
        <source src="https://example.org/uploads/com-sona.mp4?_=6">
      </video>
    `
    const expected = html`
      <video poster="https://example.org/uploads/com-sona-150x150.png">
        <source src="https://example.org/uploads/com-sona.mp4?_=6">
      </video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should fill an empty poster with an image named after the video file', async () => {
    const value = html`
      <img src="https://example.org/uploads/com-sona-150x150.png">
      <video poster="">
        <source src="https://example.org/uploads/com-sona.mp4">
      </video>
    `
    const expected = html`
      <video poster="https://example.org/uploads/com-sona-150x150.png">
        <source src="https://example.org/uploads/com-sona.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should fill a blank poster with an image named after the video file', async () => {
    const value = html`
      <img src="https://example.org/uploads/com-sona-150x150.png">
      <video poster="about:blank">
        <source src="https://example.org/uploads/com-sona.mp4">
      </video>
    `
    const expected = html`
      <video poster="https://example.org/uploads/com-sona-150x150.png">
        <source src="https://example.org/uploads/com-sona.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should fill a whitespace thumbnail on a feed-defined embed with an inline poster', async () => {
    const value = html`
      <img src="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg">
      <div
        data-enclosure
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail=" "
      ></div>
    `
    const expected = html`
      <div
        data-enclosure=""
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should keep a gallery photo numbered after the video file', async () => {
    const value = html`
      <img src="https://example.org/files/image/Wilkowiecko300825_1.jpg">
      <video>
        <source src="https://example.org/files/image/Wilkowiecko300825.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should drop an image named like the video poster in another size', async () => {
    const value = html`
      <img src="https://example.org/video/wu_1js1kiblr/wu_1js1kiblr-1280.jpg">
      <video poster="https://example.org/video/wu_1js1kiblr/wu_1js1kiblr.jpg">
        <source src="https://example.org/video/wu_1js1kiblr/wu_1js1kiblr.m3u8">
      </video>
    `
    const expected = html`
      <video poster="https://example.org/video/wu_1js1kiblr/wu_1js1kiblr.jpg">
        <source src="https://example.org/video/wu_1js1kiblr/wu_1js1kiblr.m3u8">
      </video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it("should keep another video's thumbnail with the same generic file name", async () => {
    const value = html`
      <img src="https://i.ytimg.com/vi/iHybI2G45OM/hqdefault.jpg">
      <div
        data-embed-id="FS4G3_v040A"
        data-embed-src="https://www.youtube.com/embed/FS4G3_v040A"
        data-embed-thumbnail="https://i.ytimg.com/vi/FS4G3_v040A/hqdefault.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep a gallery photo numbered beside the video poster', async () => {
    const value = html`
      <img src="https://example.org/uploads/2021/10/digiro.ir-107-600x390.webp">
      <video poster="https://example.org/uploads/2021/10/digiro.ir-108-600x364.webp">
        <source src="https://example.org/uploads/2021/10/clip.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep a screenshot sheet named after the poster with a resolution', async () => {
    const value = html`
      <img src="https://example.org/HLIC/IPZZ-704-1080p.jpeg">
      <video poster="https://example.org/HLIC/IPZZ-704.jpg">
        <source src="https://example.org/videos/trailer.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep an image named after the video file beside a poster of its own', async () => {
    const value = html`
      <img src="https://example.org/uploads/Kito-4-300x275.jpg">
      <video poster="https://example.org/uploads/IMG_2041.jpg">
        <source src="https://example.org/uploads/Kito-4.mp4">
      </video>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep an image with alt text named like the video poster', async () => {
    const value = html`
      <video
        src="https://example.org/uploads/puzzle-playground.mp4"
        poster="https://example.org/uploads/puzzle-playground-poster.jpg"
      ></video>
      <img
        src="https://example.org/uploads/puzzle-playground.png"
        alt="A blue shape-sorter puzzle board with four recesses."
      >
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep an image with a caption named like the video poster', async () => {
    const value = html`
      <video
        src="https://example.org/uploads/puzzle-playground.mp4"
        poster="https://example.org/uploads/puzzle-playground-poster.jpg"
      ></video>
      <figure>
        <img src="https://example.org/uploads/puzzle-playground.png">
        <figcaption>A board to slot the shapes in.</figcaption>
      </figure>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep an image with a WordPress caption named like the video poster', async () => {
    const value = html`
      <video
        src="https://example.org/uploads/puzzle-playground.mp4"
        poster="https://example.org/uploads/puzzle-playground-poster.jpg"
      ></video>
      <div class="wp-caption">
        <img src="https://example.org/uploads/puzzle-playground.png">
        <p class="wp-caption-text">A board to slot the shapes in.</p>
      </div>
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should keep an image with alt text named after the video file', async () => {
    const value = html`
      <video>
        <source src="https://example.org/posts/extension-emails-1.mp4">
      </video>
      <img
        src="https://example.org/posts/extension-emails-1.webp"
        alt="The suggestions panel of the extension"
      >
    `

    expect(await transform(value)).toEqualHtml(value)
  })

  it('should move an image whose figure captions the video too', async () => {
    const value = html`
      <figure>
        <video src="https://example.org/uploads/com-sona.mp4"></video>
        <img src="https://example.org/uploads/com-sona.png">
        <figcaption>The band on stage.</figcaption>
      </figure>
    `
    const expected = html`
      <figure>
        <video
          src="https://example.org/uploads/com-sona.mp4"
          poster="https://example.org/uploads/com-sona.png"
        ></video>
        <figcaption>The band on stage.</figcaption>
      </figure>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  // The file name spelled as a title, the file name itself, and the title of the post.
  const nameOnlyAlts = ['Com Sona', 'com-sona.png', 'An evening with the band']

  it.each(nameOnlyAlts)('should move an image whose alt text is only %s', async (alt) => {
    const value = html`
      <video src="https://example.org/uploads/com-sona.mp4"></video>
      <img
        src="https://example.org/uploads/com-sona.png"
        alt="${alt}"
      >
    `
    const expected = html`
      <video
        src="https://example.org/uploads/com-sona.mp4"
        poster="https://example.org/uploads/com-sona.png"
      ></video>
    `
    const context: TransformContext = {
      ...baseContext,
      articleTitle: 'An evening with the band',
    }

    expect(await transform(value, context)).toEqualHtml(expected)
  })

  it('should keep an image named like a poster taken from the post', async () => {
    const value = html`
      <video src="https://example.org/posts/extension-emails-1.mp4"></video>
      <img src="https://example.org/posts/extension-emails-1.png">
      <img src="https://example.org/posts/extension-emails-1.webp">
    `
    const expected = html`
      <video
        src="https://example.org/posts/extension-emails-1.mp4"
        poster="https://example.org/posts/extension-emails-1.png"
      ></video>
      <img src="https://example.org/posts/extension-emails-1.webp">
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should drop another size of an image it moved to the poster', async () => {
    const value = html`
      <video src="https://example.org/posts/interview.mp4"></video>
      <img src="https://example.org/posts/interview.jpg">
      <img
        src="https://example.org/posts/interview-300x169.jpg"
        alt="The minister at her desk"
      >
    `
    const expected = html`
      <video
        src="https://example.org/posts/interview.mp4"
        poster="https://example.org/posts/interview.jpg"
      ></video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should move an image whose caption is only the file name', async () => {
    const value = html`
      <video src="https://example.org/uploads/com-sona.mp4"></video>
      <figure>
        <img src="https://example.org/uploads/com-sona.png">
        <figcaption>com-sona.png</figcaption>
      </figure>
    `
    const expected = html`
      <video
        src="https://example.org/uploads/com-sona.mp4"
        poster="https://example.org/uploads/com-sona.png"
      ></video>
      <figure>
        <figcaption>com-sona.png</figcaption>
      </figure>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should take no enclosure for the poster beside a described one named after the video', async () => {
    const value = html`
      <img
        src="https://example.org/uploads/harbour-tour.png"
        alt="A map of the docks"
        data-enclosure=""
      >
      <img src="https://example.org/uploads/logo.png" data-enclosure="">
      <video src="https://example.org/uploads/harbour-tour.mp4"></video>
    `
    const expected = html`
      <img
        src="https://example.org/uploads/harbour-tour.png"
        alt="A map of the docks"
      >
      <img src="https://example.org/uploads/logo.png">
      <video src="https://example.org/uploads/harbour-tour.mp4"></video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should drop an image with alt text that is the video poster in another size', async () => {
    const value = html`
      <img
        src="https://example.org/uploads/interview-300x169.jpg"
        alt="The minister at her desk"
      >
      <video
        src="https://example.org/uploads/clip.mp4"
        poster="https://example.org/uploads/interview.jpg"
      ></video>
    `
    const expected = html`
      <video
        src="https://example.org/uploads/clip.mp4"
        poster="https://example.org/uploads/interview.jpg"
      ></video>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should move an image with alt text whose url names the video id', async () => {
    const value = html`
      <img
        src="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
        alt="The singer in a trench coat"
      >
      <div data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"></div>
    `
    const expected = html`
      <div
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ></div>
    `

    expect(await transform(value)).toEqualHtml(expected)
  })

  it('should be idempotent', async () => {
    const value = html`
      <img src="https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg">
      <div
        data-embed-src="https://www.youtube.com/embed/dQw4w9WgXcQ"
        data-embed-thumbnail="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
      ></div>
    `
    const once = await transform(value)
    const twice = await transform(once)

    expect(twice).toEqualHtml(once)
  })
})

describeForEachParser('assignVideoPosters under heuristics', (parseHtml) => {
  const convert = (value: string, enclosures: Array<{ url: string; type?: string }>) => {
    return tidyContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.org/post',
      enclosures,
      heuristics: true,
    })
  }

  it('should keep a captioned image named like the video poster', async () => {
    const value = html`
      <video
        controls
        src="https://example.org/uploads/puzzle-playground.mp4"
        poster="https://example.org/uploads/puzzle-playground-poster.jpg"
      ></video>
      <figure>
        <img
          src="https://example.org/uploads/puzzle-playground.png"
          alt="A blue shape-sorter puzzle board with four recesses."
        >
        <figcaption>A board to slot the shapes in.</figcaption>
      </figure>
    `

    expect(await convert(value, [])).toEqualHtml(value)
  })

  it('should keep every photo of an archive item beside its video', async () => {
    const value = '<p>The Lesbian Avengers Eat Fire, Too</p>'
    const enclosures = [
      {
        url: 'https://example.org/files/original/44bc4331f3f615ae446637439c0fb89c.png',
        type: 'image/png',
      },
      {
        url: 'https://example.org/files/original/3804f8c681d45a5bc6e8fbfab6c0a2cc.mp4',
        type: 'video/mp4',
      },
      {
        url: 'https://example.org/files/original/5ac6d68ad69a2ad0012d9e1175520c22.JPG',
        type: 'image/jpeg',
      },
      {
        url: 'https://example.org/files/original/160ab58125cf1443da70aeaa1a53e93a.JPG',
        type: 'image/jpeg',
      },
      {
        url: 'https://example.org/files/original/fe42a004954a215dccceec2ad6371459.JPG',
        type: 'image/jpeg',
      },
    ]
    const expected = html`
      <video
        poster="https://example.org/files/original/44bc4331f3f615ae446637439c0fb89c.png"
        controls
        src="https://example.org/files/original/3804f8c681d45a5bc6e8fbfab6c0a2cc.mp4"
      ></video>
      <img src="https://example.org/files/original/5ac6d68ad69a2ad0012d9e1175520c22.JPG">
      <img src="https://example.org/files/original/160ab58125cf1443da70aeaa1a53e93a.JPG">
      <img src="https://example.org/files/original/fe42a004954a215dccceec2ad6371459.JPG">
      <p>The Lesbian Avengers Eat Fire, Too</p>
    `

    expect(await convert(value, enclosures)).toEqualHtml(expected)
  })

  it('should keep an image enclosure listed after the video in its place', async () => {
    const value = '<p>Antonello Colonna, chef alle Olimpiadi.</p>'
    const enclosures = [
      { url: 'https://example.org/pictures/2025/11/27/162638436-f0210e19.jpg', type: 'image/jpeg' },
      { url: 'https://example.org/pictures/2025/11/27/162638437-dca5ca4a.jpg', type: 'image/jpeg' },
      {
        url: 'https://example.org/1/273/cf1af260-ae33-4fb5-91d8-71418391765b.mp4',
        type: 'video/mp4',
      },
      {
        url: 'https://example.org/pictures/kolumbus/2025/11/27/a82710ec_thumb_1764260796233.jpg',
        type: 'image/jpeg',
      },
    ]
    const expected = html`
      <img src="https://example.org/pictures/2025/11/27/162638437-dca5ca4a.jpg">
      <video
        poster="https://example.org/pictures/2025/11/27/162638436-f0210e19.jpg"
        controls
        src="https://example.org/1/273/cf1af260-ae33-4fb5-91d8-71418391765b.mp4"
      ></video>
      <img src="https://example.org/pictures/kolumbus/2025/11/27/a82710ec_thumb_1764260796233.jpg">
      <p>Antonello Colonna, chef alle Olimpiadi.</p>
    `

    expect(await convert(value, enclosures)).toEqualHtml(expected)
  })

  it('should drop a YouTube thumbnail enclosure on its YouTube video', async () => {
    const value = '<p>You can see the interview below.</p>'
    const enclosures = [
      { url: 'https://img.youtube.com/vi/UaVU95gsXW8/0.jpg', type: 'image/jpeg' },
      { url: 'https://www.youtube.com/embed/UaVU95gsXW8' },
    ]
    const expected = html`
      <div
        data-embed-provider="youtube"
        data-embed-id="UaVU95gsXW8"
        data-embed-src="https://www.youtube.com/embed/UaVU95gsXW8"
        data-embed-url="https://www.youtube.com/watch?v=UaVU95gsXW8"
        data-embed-thumbnail="https://i.ytimg.com/vi/UaVU95gsXW8/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
      <p>You can see the interview below.</p>
    `

    expect(await convert(value, enclosures)).toEqualHtml(expected)
  })

  it('should keep a single image enclosure when the embed already has a thumbnail', async () => {
    const value = '<p>All is set for the premiere.</p>'
    const enclosures = [
      {
        url: 'https://example.org/downloads/698/download/premiere.jpg?cb=3d7c6da47266c12d',
        type: 'image/jpeg',
      },
      { url: 'http://www.youtube.com/watch?v=-GraOPPwGfA' },
    ]
    const expected = html`
      <img src="https://example.org/downloads/698/download/premiere.jpg?cb=3d7c6da47266c12d">
      <div
        data-embed-provider="youtube"
        data-embed-id="-GraOPPwGfA"
        data-embed-src="https://www.youtube.com/embed/-GraOPPwGfA"
        data-embed-url="https://www.youtube.com/watch?v=-GraOPPwGfA"
        data-embed-thumbnail="https://i.ytimg.com/vi/-GraOPPwGfA/hqdefault.jpg"
        data-embed-ratio="16/9"
      ></div>
      <p>All is set for the premiere.</p>
    `

    expect(await convert(value, enclosures)).toEqualHtml(expected)
  })

  it('should keep the image enclosure beside a body video the feed also lists as an enclosure', async () => {
    const value = html`
      <video controls>
        <source
          src="https://example.org/videos/clip.mp4"
          type="video/mp4"
        >
      </video>
    `
    const enclosures = [
      { url: 'https://example.org/videos/clip.mp4', type: 'video/mp4' },
      { url: 'https://example.org/images/cover.jpg', type: 'image/jpeg' },
    ]
    const expected = html`
      <img src="https://example.org/images/cover.jpg">
      <video controls>
        <source
          src="https://example.org/videos/clip.mp4"
          type="video/mp4"
        >
      </video>
    `

    expect(await convert(value, enclosures)).toEqualHtml(expected)
  })

  it('should keep the image enclosure beside a body video a measured enclosure repeats', async () => {
    const value = '<video controls src="https://example.org/videos/clip.mp4"></video>'
    const result = await tidyContent(value, {
      parseHtmlFn: parseHtml,
      baseUrl: 'https://example.org/post',
      enclosures: [
        { url: 'https://media.blubrry.com/show/example.org/videos/clip.mp4', type: 'video/mp4' },
        { url: 'https://example.org/images/cover.jpg', type: 'image/jpeg' },
      ],
      heuristics: true,
      matchUrlFn: (url) => {
        return url === 'https://media.blubrry.com/show/example.org/videos/clip.mp4'
          ? 'https://example.org/videos/clip.mp4'
          : url
      },
    })
    const expected = html`
      <img src="https://example.org/images/cover.jpg">
      <video controls src="https://example.org/videos/clip.mp4"></video>
    `

    expect(result).toEqualHtml(expected)
  })

  it('should keep a second rendition of the poster under another file name', async () => {
    const value = '<p>Amnistía Internacional ha detectado casos de tortura.</p>'
    const enclosures = [
      {
        url: 'https://example.org/imagenes/2014/05/12/actualidad/1399918141_217201_1399920928_miniatura_normal.jpg',
        type: 'image/jpeg',
      },
      {
        url: 'https://example.org/imagenes/2014/05/12/actualidad/1399918141_217201_1399920928_noticia_normal.jpg',
        type: 'image/jpeg',
      },
      {
        url: 'https://example.org/videos/2014/05/12/actualidad/1399918141_217201_1399965313.mp4',
        type: 'video/m4v',
      },
    ]
    const expected = html`
      <img src="https://example.org/imagenes/2014/05/12/actualidad/1399918141_217201_1399920928_noticia_normal.jpg">
      <video
        poster="https://example.org/imagenes/2014/05/12/actualidad/1399918141_217201_1399920928_miniatura_normal.jpg"
        controls
        src="https://example.org/videos/2014/05/12/actualidad/1399918141_217201_1399965313.mp4"
      ></video>
      <p>Amnistía Internacional ha detectado casos de tortura.</p>
    `

    expect(await convert(value, enclosures)).toEqualHtml(expected)
  })
})
