import { trimString } from 'trousse'
import type { DomTransform } from '../../types.js'
import { isBlockElement, isElement, isGeneratedWrapper, isText } from '../../utils/dom.js'

// A no-break space is left out, since an editor writes one to hold an empty line open.
const blankRegex = /^[ \t\r]*$/
const openingNewlineRegex = /^[ \t\r]*\n/

// WordPress writes a <p> per group of lines, and its margin is the gap between two groups.
const hasLineGroups = (pre: Element): boolean => {
  return Array.from(pre.querySelectorAll('p')).some((paragraph) => {
    return !!trimString(paragraph.textContent)?.includes('\n')
  })
}

// VS Code and other editors write a <div> or a <p> per code line, with no newline between them.
const splitLineBlocks = (pre: Element, breaks: ReadonlySet<Node>): void => {
  const lineBlockTags = hasLineGroups(pre) ? ['div'] : ['div', 'p']
  const blocks: Array<Element> = []
  const lineEnds: Array<Element> = []
  const lineStarts: Array<Element> = []
  const openBlocks: Array<Element> = []
  const stack: Array<Node | undefined> = Array.from(pre.childNodes).reverse()
  let hasOpenLine = false
  let endsInSpaces = false
  let closedBlock: Element | undefined

  while (stack.length > 0) {
    const node = stack.pop()

    // The end of a block, whose line the content after it must not join.
    if (!node) {
      const block = openBlocks.pop()
      hasOpenLine = hasOpenLine || endsInSpaces
      endsInSpaces = false
      closedBlock = hasOpenLine ? block : undefined
      continue
    }

    if (isElement(node) && lineBlockTags.includes(node.localName) && !isGeneratedWrapper(node)) {
      if (closedBlock?.parentNode?.contains(node) && closedBlock.parentNode !== node.parentNode) {
        lineEnds.push(closedBlock)
      } else if (hasOpenLine) {
        lineStarts.push(node)
      }

      blocks.push(node)
      openBlocks.push(node)
      stack.push(undefined)
      hasOpenLine = false
      endsInSpaces = false
      closedBlock = undefined
    } else if (isElement(node) && isBlockElement(node)) {
      // A list or a table ends its line with no newline, so the blocks beside it have to stay.
      return
    }

    const isFilledText = isText(node) && !blankRegex.test(node.data)

    if (isFilledText || (isElement(node) && node.localName === 'img')) {
      const text = isFilledText ? node.data : ''

      // A <br> right after a block is an empty line, where a newline there only ends the block.
      if (closedBlock && (breaks.has(node) || !openingNewlineRegex.test(text))) {
        lineEnds.push(closedBlock)
      }

      const lastLine = text.slice(text.lastIndexOf('\n') + 1)
      hasOpenLine = !text.includes('\n') || !blankRegex.test(lastLine)
      endsInSpaces = openBlocks.length > 0 && !hasOpenLine && !!lastLine
      closedBlock = undefined
    } else if (isText(node) && node.data && openBlocks.length > 0 && !closedBlock) {
      // A line of spaces is a line too. Without its break the spaces would indent the next one.
      hasOpenLine = true
    }

    // linkedom builds the list again on every read.
    const children = node.childNodes

    for (let index = children.length - 1; index >= 0; index--) {
      stack.push(children[index])
    }
  }

  for (const block of lineEnds) {
    block.after('\n')
  }

  for (const block of lineStarts) {
    block.before('\n')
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
    const breaks = new Set<Node>()

    // Rewriting innerHTML instead mangles the entities in a <pre><code> sample.
    for (const br of document.querySelectorAll('pre br')) {
      const newline = document.createTextNode('\n')
      br.replaceWith(newline)
      breaks.add(newline)
    }

    for (const pre of document.querySelectorAll('pre')) {
      // The text around a nested <pre> stays as it is, and its first line would join that text.
      if (!pre.parentElement?.closest('pre')) {
        splitLineBlocks(pre, breaks)
      }
    }
  }
}
