import { expect, it } from 'bun:test'
import { transformContent } from './index.js'
import { describeForEachParser } from './tests.js'

// One token repeated in a value the pipeline reads, long enough to time out where it is read again
// from each of its positions.
const longRuns: Record<string, string> = {
  'image file name': [
    '<video src="https://example.com/clip-one.mp4" poster="https://example.com/cover-one.jpg"></video>',
    `<img src="https://example.com/photo-${'x11111'.repeat(40)}-end.jpg">`.repeat(40),
  ].join(''),
  'svg tag': `<svg><path${' '.repeat(400000)}</svg>`,
  'svg tags': `<svg>${'<a '.repeat(100000)}</svg>`,
  'Weebly poster path': `<div class="wsite-video-wrapper"><style>#a { background: url(${'/uploads/'.repeat(40000)}; }</style></div>`,
  'Weebly css urls': `<div class="wsite-video-wrapper"><style>#a { background: ${'url('.repeat(80000)}; }</style></div>`,
  'Speaker Deck id': `<script class="speakerdeck-embed" data-id="40746bbd65b944eb848e90ab1be552c0${'?slide='.repeat(50000)}&amp;"></script>`,
  'RTVE title': `<embed src="http://www.rtve.es/swf/FLVPlayer.swf" flashvars="nielsen=assetID::420589${',title::'.repeat(60000)}%0A.&amp;config=http://www.rtve.es/swf/data/rtve_config_audio_embed.xml">`,
}

describeForEachParser('transformContent on a long run', (parseHtml) => {
  it.each(Object.keys(longRuns))('should read the %s', async (name) => {
    const value = `<p>Before</p>${longRuns[name]}`
    const expected = '<p>Before</p>'
    const result = await transformContent(value, { parseHtmlFn: parseHtml, heuristics: true })

    expect(result).toStartWith(expected)
  })
})
