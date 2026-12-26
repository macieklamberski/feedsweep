import type { StringTransform } from '../../types.js'

const pictureOrCommentRegex = /<!--|<(\/?)picture(?=[\s/>])/gi
// A tag up to its `>`, past any `>` inside a quoted value.
const tagRegex = /<(\/?[a-z]+)(?=[\s/>])(?:[^>=]|=(?!\s*["'])|=\s*(?:"[^"]*"|'[^']*'))*>/iy
const whitespaceRegex = /\s*/y

const commentStart = '<!--'
const commentEnd = '-->'

// What a publisher or a lazy loader puts around the image.
const imageWrappers = ['a', 'noscript', 'span']

type Tag = {
  name: string
  end: number
}

const findUnclosedPictures = (html: string): Array<number> => {
  const open: Array<number> = []

  pictureOrCommentRegex.lastIndex = 0

  while (true) {
    const match = pictureOrCommentRegex.exec(html)

    if (!match) {
      return open
    }

    if (match[0] === commentStart) {
      const end = html.indexOf(commentEnd, match.index)

      // The parser reads the rest of the post as the comment.
      if (end === -1) {
        return open
      }

      pictureOrCommentRegex.lastIndex = end
      continue
    }

    if (match[1]) {
      open.pop()
    } else {
      open.push(match.index)
    }
  }
}

// The tag at the position, past whitespace, comments and the `<br>` WordPress writes at the end of
// each line.
const readTag = (html: string, position: number): Tag | undefined => {
  let start = position

  while (true) {
    whitespaceRegex.lastIndex = start
    whitespaceRegex.exec(html)
    start = whitespaceRegex.lastIndex

    if (html.startsWith(commentStart, start)) {
      const close = html.indexOf(commentEnd, start)

      if (close === -1) {
        return
      }

      start = close + commentEnd.length
      continue
    }

    tagRegex.lastIndex = start

    const name = tagRegex.exec(html)?.[1].toLowerCase()

    if (!name) {
      return
    }

    if (name !== 'br') {
      return { name, end: tagRegex.lastIndex }
    }

    start = tagRegex.lastIndex
  }
}

// The end of an image, or of a wrapper that holds nothing else.
const findImageEnd = (html: string, tag: Tag): number | undefined => {
  if (tag.name === 'img') {
    return tag.end
  }

  if (!imageWrappers.includes(tag.name)) {
    return
  }

  const image = readTag(html, tag.end)

  if (image?.name !== 'img') {
    return
  }

  const close = readTag(html, image.end)

  if (close?.name === `/${tag.name}`) {
    return close.end
  }
}

// The end of what belongs to the <picture> at the position: its sources and one image,
// with the copy a lazy loader keeps in a <noscript>.
const findPictureEnd = (html: string, start: number): number | undefined => {
  let end = readTag(html, start)?.end
  let hasImage = false

  while (end !== undefined) {
    const tag = readTag(html, end)

    if (!tag) {
      break
    }

    if (tag.name === 'source' || tag.name === '/source') {
      end = tag.end
      continue
    }

    const isCopy = tag.name === 'noscript'
    const imageEnd = findImageEnd(html, tag)

    if (!imageEnd || (hasImage && !isCopy)) {
      break
    }

    end = imageEnd
    hasImage = hasImage || !isCopy
  }

  return end
}

// A <picture> the feed never closes, which takes the rest of the post inside it.
export const closeUnclosedPictures: StringTransform = () => {
  return (html) => {
    let result = ''
    let position = 0

    for (const start of findUnclosedPictures(html)) {
      // A broken tag before this one runs over it.
      if (start < position) {
        continue
      }

      const end = findPictureEnd(html, start)

      if (!end) {
        break
      }

      result += `${html.slice(position, end)}</picture>`
      position = end
    }

    return `${result}${html.slice(position)}`
  }
}
