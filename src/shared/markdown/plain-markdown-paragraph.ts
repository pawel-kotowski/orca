// Repeating the Unicode class can exhaust the regex stack on a long paragraph.
const NON_PROSE =
  /[^\p{L}\p{M}\p{N} \n.,:;!?'"\u201c\u201d\u2018\u2019()\u3001\u3002\uff01\uff1f\uff0c\uff1a\uff1b\u2026\u2014\u2013-]/u

export function plainMarkdownParagraphText(source: string, allowSoftBreaks = false): string | null {
  if (!/^\p{L}/u.test(source) || NON_PROSE.test(source) || /www\./i.test(source)) {
    return null
  }
  // A line can start a block. Even one space before a break changes the text.
  if (source.includes('\n') && (!allowSoftBreaks || / \n|\n(?!\p{L}|$)/u.test(source))) {
    return null
  }
  return source.trimEnd()
}
