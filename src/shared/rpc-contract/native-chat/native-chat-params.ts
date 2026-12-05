import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import type { AgentType } from '../../agent-status/contracts/agent-status-types'

// Expose the same transcript readers over RPC for paired mobile/web native chat.

export const NativeChatSession = lazyZodSchema(() =>
  z.object({
    agent: z
      .unknown()
      .transform((v) => (typeof v === 'string' ? v : ''))
      .pipe(z.string().min(1, 'Missing agent'))
      .transform((v) => v as AgentType),
    sessionId: z
      .unknown()
      .transform((v) => (typeof v === 'string' ? v : ''))
      .pipe(z.string().min(1, 'Missing session id')),
    // Clamp history windows so paging past the cap stops cleanly instead of failing “load earlier”.
    limit: z
      .number()
      .int()
      .positive()
      .transform((value) => Math.min(value, MOBILE_NATIVE_CHAT_MAX_WINDOW))
      .optional(),
    // Use the same cleanup token for registration/unsubscribe; absent retains legacy agent:sessionId keys.
    subscriptionId: z.string().min(1).optional(),
    // Hook transcript paths locate files when provider session IDs no longer name them; optional for old clients.
    transcriptPath: z.string().min(1).optional(),
    // Gate pending snapshots: legacy clients mistake them for settled empty history and overwrite retention/unblock drafts.
    capabilities: z
      .object({
        transcriptPending: z.literal(1).optional(),
        transcriptSourceOrder: z.literal(1).optional()
      })
      .optional(),
    beforeOffset: z.number().int().nonnegative().optional(),
    // The newest row the client holds; a value this host can't read means no resume, not a failed subscribe.
    resumeAfter: z
      .object({
        id: z.string().min(1),
        transcriptOrder: z.number(),
        timestamp: z.number().nullable()
      })
      .optional()
      .catch(undefined)
  })
)

export type NativeChatResumePoint = NonNullable<z.infer<typeof NativeChatSession>['resumeAfter']>

export const NativeChatUnsubscribe = lazyZodSchema(() =>
  z.object({
    subscriptionId: z.string().min(1).optional()
  })
)

export const MOBILE_NATIVE_CHAT_MAX_WINDOW = 2000

/** A terminal-backed Claude chat's own subagents, read on the host that runs the agent. */
export const NativeChatReadClaudeSubagents = z.object({
  agent: z.string().min(1),
  sessionId: z.string().min(1),
  transcriptPath: z.string().min(1).optional()
})

/** The login a terminal-backed Claude chat's session runs on, read on the host from its folder. */
export const NativeChatClaudeSessionLogin = z.object({
  transcriptPath: z.string().min(1)
})

/** The logins a terminal-backed Claude chat can run on, on the host that runs it. */
export const NativeChatClaudeLogins = z.object({
  terminal: z.string().min(1).optional(),
  transcriptPath: z.string().min(1).optional()
})

/** Moves a terminal-backed Claude chat to another of its host's logins. */
export const NativeChatMoveClaudeLogin = z.object({
  terminal: z.string().min(1),
  configDir: z.string().min(1),
  transcriptPath: z.string().min(1).optional()
})

/** A terminal-backed Claude chat's shortened copy, written on the host that holds its transcript. */
export const NativeChatForkClaudeTranscript = z.object({
  sessionId: z.string().min(1),
  transcriptPath: z.string().min(1).optional(),
  cut: z.object({
    kind: z.enum(['through-response', 'before-prompt']),
    uuid: z.string().min(1)
  })
})

/** Local: Find over a terminal-backed chat's whole transcript, on the host that holds it. */
export const NativeChatFindInTranscript = z.object({
  agent: z.string().min(1),
  sessionId: z.string().min(1),
  transcriptPath: z.string().min(1).optional(),
  query: z.string(),
  range: z.object({ from: z.number(), to: z.number() }).optional(),
  anchor: z.number().optional(),
  index: z.number().int().nonnegative().optional(),
  firstOnly: z.literal(true).optional()
})
