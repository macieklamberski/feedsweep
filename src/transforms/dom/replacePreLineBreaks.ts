import { trimString } from 'trousse'
import type { DomTransform } from '../../types.js'
import { isBlockElement, isElement, isPlaceholder, isText } from '../../utils/dom.js'

const lineTags = ['div', 'p']
const newlineRegex = /^\s*\n\s*$/

const isLine = (element: Element): boolean => {
  const { textContent } = element

  if (textContent.includes('\n') || (trimString(textContent) && element.querySelector('br'))) {
    return false
  }

  return !isPlaceholder(element) && !Array.from(element.querySelectorAll('*')).some(isBlockElement)
}

// VS Code and other editors write a <div> or a <p> per code line, with no newline between them.
const unwrapLines = (pre: Element): void => {
  let container = pre

  while (container.childNodes.length === 1 && container.firstElementChild) {
    container = container.firstElementChild
  }

  const nodes = Array.from(container.childNodes)
  const lines = nodes.filter(isElement).filter((element) => element.localName !== 'br')
  const hasOtherText = nodes.some((node) => isText(node) && !newlineRegex.test(node.data))

  const tag = lineTags.find((name) => lines.every((line) => line.localName === name))

  if (!tag || lines.length < 2 || hasOtherText || !lines.every(isLine)) {
    return
  }

  for (const line of lines) {
    if (line.nextSibling && !isText(line.nextSibling)) {
      line.after('\n')
    }

    line.querySelector('br')?.remove()

    while (line.firstChild) {
      line.before(line.firstChild)
    }

    line.remove()
  }
}

// A <br> inside <pre> doubles the line break the preserved whitespace already renders.
export const replacePreLineBreaks: DomTransform = () => {
  return (document) => {
    for (const pre of document.querySelectorAll('pre')) {
      unwrapLines(pre)

      // Rewriting innerHTML instead mangles the entities in a <pre><code> sample.
      for (const br of pre.querySelectorAll('br')) {
        br.replaceWith('\n')
      }
    }
  }
}
