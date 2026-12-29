import type { DomTransform } from '../../types.js'
import { isElement, isGeneratedWrapper, isText } from '../../utils/dom.js'

const lineBlockTags = ['div', 'p']

// A no-break space is left out, since an editor writes one to hold an empty line open.
const blankRegex = /^[ \t\r]*$/
const openingNewlineRegex = /^[ \t\r]*\n/

// VS Code and other editors write a <div> or a <p> per code line, with no newline between them.
const splitLineBlocks = (pre: Element): void => {
  const blocks: Array<Element> = []
  const stack: Array<Node | undefined> = Array.from(pre.childNodes).reverse()
  let hasOpenLine = false
  let isBreakDue = false

  while (stack.length > 0) {
    const node = stack.pop()

    if (isText(node)) {
      if (isBreakDue && !blankRegex.test(node.data)) {
        node.data = openingNewlineRegex.test(node.data) ? node.data : `\n${node.data}`
        isBreakDue = false
      }

      const lastLine = node.data.slice(node.data.lastIndexOf('\n') + 1)
      const isNewLine = lastLine.length < node.data.length
      hasOpenLine = !blankRegex.test(lastLine) || (hasOpenLine && !isNewLine)
      isBreakDue = isBreakDue && !isNewLine

      continue
    }

    // The end of a block, whose text the next one must not join.
    if (!node) {
      isBreakDue = hasOpenLine
      continue
    }

    if (isElement(node) && lineBlockTags.includes(node.localName) && !isGeneratedWrapper(node)) {
      blocks.push(node)
      isBreakDue = hasOpenLine
      stack.push(undefined)
    }

    for (let index = node.childNodes.length - 1; index >= 0; index--) {
      stack.push(node.childNodes[index])
    }
  }

  // In document order, so each node moves once however deep the blocks nest.
  for (const block of blocks) {
    while (block.firstChild) {
      block.parentNode?.insertBefore(block.firstChild, block)
    }

    block.remove()
  }
}

// A <br> inside <pre> doubles the line break the preserved whitespace already renders.
export const replacePreLineBreaks: DomTransform = () => {
  return (document) => {
    const pres = document.querySelectorAll('pre')

    // Rewriting innerHTML instead mangles the entities in a <pre><code> sample.
    for (const pre of pres) {
      for (const br of pre.querySelectorAll('br')) {
        const parent = br.parentNode

        if (parent) {
          parent.replaceChild(document.createTextNode('\n'), br)
        }
      }

      splitLineBlocks(pre)
    }
  }
}
