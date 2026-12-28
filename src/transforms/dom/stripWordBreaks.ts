import type { DomTransform } from '../../types.js'

// A <wbr> inside a bare url, which splits the text node so linkification sees only a dead stub.
// Email clients emit `youtu.be/<wbr>{id}` for long links.
export const stripWordBreaks: DomTransform = () => {
  return (document) => {
    const wbrs = Array.from(document.getElementsByTagName('wbr'))

    if (wbrs.length === 0) {
      return
    }

    for (const wbr of wbrs) {
      wbr.remove()
    }

    document.body.normalize()
  }
}
