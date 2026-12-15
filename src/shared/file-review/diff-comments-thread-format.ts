// Apart from diff-comments-format so the phone page, which never holds threaded notes, does not load it.
import type { DiffComment } from './diff-comment-types'
import {
  escapeNoteText,
  excerptLines,
  formatDiffComment,
  locationLabelOf
} from './diff-comments-format'

/** Code and visual notes keep a thread an agent can answer on, so they stay after a send. */
export function isThreadedDiffComment(comment: Pick<DiffComment, 'source'>): boolean {
  return comment.source === 'code' || comment.source === 'visual'
}

function threadLines(c: DiffComment): string[] {
  const replies = c.replies ?? []
  return [
    ...replies.map(
      (reply) =>
        `${reply.author === 'agent' ? 'Agent' : 'User'} reply: "${escapeNoteText(reply.body)}"`
    ),
    ...(c.resolvedAt ? ['Resolved: yes'] : [])
  ]
}

function formatThreadedDiffComment(c: DiffComment): string {
  const escaped = escapeNoteText(c.body)
  if (c.source === 'visual' && c.visual) {
    return [
      `Note: ${c.id}`,
      `Visual: ${c.filePath}`,
      `Part: ${c.visual.selector}`,
      ...(c.visual.show ? [`Shows code: ${c.visual.show}`] : []),
      ...excerptLines(c.visual.text),
      `User comment: "${escaped}"`,
      ...threadLines(c)
    ].join('\n')
  }
  return [
    `Note: ${c.id}`,
    `File: ${c.filePath}`,
    'Source: code',
    locationLabelOf(c),
    ...excerptLines(c.selectedText),
    `User comment: "${escaped}"`,
    ...threadLines(c)
  ].join('\n')
}

export function formatDiffCommentWithThread(c: DiffComment): string {
  return isThreadedDiffComment(c) ? formatThreadedDiffComment(c) : formatDiffComment(c)
}

/** What an agent may do with threaded notes; printed once after them. */
export const THREADED_NOTES_ANSWER_HINT =
  'Answer here in chat, or on a note\'s own thread: `orca notes reply <note id> --body "<answer>"` (it shows on the note in Orca), and `orca notes resolve <note id>` once it is done. `orca notes list` shows every note with its thread.'

export function formatDiffCommentsWithThreads(comments: readonly DiffComment[]): string {
  const body = comments.map(formatDiffCommentWithThread).join('\n\n')
  return comments.some(isThreadedDiffComment) ? `${body}\n\n${THREADED_NOTES_ANSWER_HINT}` : body
}
