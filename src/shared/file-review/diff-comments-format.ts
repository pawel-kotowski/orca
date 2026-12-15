import type { DiffComment } from './diff-comment-types'

function isMarkdownComment(comment: Pick<DiffComment, 'source'>): boolean {
  return comment.source === 'markdown'
}

export function escapeNoteText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
}

export function locationLabelOf(c: DiffComment): string {
  return c.lineNumber === 0
    ? 'Scope: file'
    : c.startLine !== undefined && c.startLine !== c.lineNumber
      ? `Lines: ${c.startLine}-${c.lineNumber}`
      : `Line: ${c.lineNumber}`
}

export function excerptLines(text: string | undefined): string[] {
  const excerpt = text?.trim()
  return excerpt ? [`Excerpt:\n${quoteMarkdownNoteExcerpt(excerpt)}`] : []
}

// The phone's formatter: it only holds diff and markdown notes. Desktop uses diff-comments-thread-format.
// Keep the pasted review-note contract deterministic and quote-safe across clients/agents.
export function formatDiffComment(c: DiffComment): string {
  const escaped = escapeNoteText(c.body)
  const locationLabel = locationLabelOf(c)
  if (!isMarkdownComment(c)) {
    return [`File: ${c.filePath}`, locationLabel, `User comment: "${escaped}"`].join('\n')
  }
  // Line numbers go stale once the file is edited; the text the note was left on still locates it.
  return [
    `File: ${c.filePath}`,
    'Source: markdown',
    locationLabel,
    ...excerptLines(c.selectedText),
    `User comment: "${escaped}"`
  ].join('\n')
}

export function quoteMarkdownNoteExcerpt(text: string): string {
  return `> ${text.replace(/\r\n|\r|\n/g, '\n> ')}`
}

export function formatDiffComments(comments: readonly DiffComment[]): string {
  return comments.map(formatDiffComment).join('\n\n')
}
