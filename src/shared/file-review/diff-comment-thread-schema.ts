// Apart from diff-comment-schema so the phone page, which never holds threaded notes, does not load it.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { DiffCommentSchema } from './diff-comment-schema'

/** A review note as the host keeps it: code and visual notes carry a thread. */
export const ThreadedDiffCommentSchema = lazyZodSchema(() =>
  DiffCommentSchema.extend({
    source: z.enum(['diff', 'markdown', 'code', 'visual']).optional(),
    visual: z
      .object({
        file: z.string(),
        sessionId: z.string(),
        environmentId: z.string().optional(),
        chatTabId: z.string().optional(),
        title: z.string().optional(),
        selector: z.string(),
        text: z.string(),
        show: z.string().optional()
      })
      .optional(),
    replies: z
      .array(
        z.object({
          id: z.string(),
          author: z.enum(['user', 'agent']),
          body: z.string(),
          createdAt: z.number().finite()
        })
      )
      .optional(),
    resolvedAt: z.number().finite().optional()
  })
)

export const ThreadedDiffCommentDeliverySnapshotSchema = lazyZodSchema(() =>
  ThreadedDiffCommentSchema.pick({
    id: true,
    body: true,
    filePath: true,
    lineNumber: true,
    startLine: true,
    selectedText: true,
    source: true,
    updatedAt: true
  })
)
