import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import { deriveNativeChatContextUsage } from '../../../../shared/native-chat/native-chat-context-usage'
import type { NativeChatContextUsageSummary } from '../../../../shared/native-chat/native-chat-context-usage-summary'

/** Default Gemini / Antigravity context window when the model catalog does not specify one. */
export const ANTIGRAVITY_DEFAULT_CONTEXT_WINDOW_TOKENS = 1_000_000

/**
 * How full a terminal-backed Antigravity chat's context window is: the newest reply's prompt
 * tokens (`input_tokens + cache_read_tokens`) over its catalog window or the 1M Gemini default.
 */
export function antigravityTranscriptContextUsageSummary(
  messages: readonly NativeChatMessage[],
  catalogWindows?: Readonly<Record<string, number>>
): NativeChatContextUsageSummary | null {
  const usage = deriveNativeChatContextUsage(messages, (message) => {
    const listed = message.model ? catalogWindows?.[message.model] : undefined
    return typeof listed === 'number' && Number.isFinite(listed) && listed > 0
      ? listed
      : ANTIGRAVITY_DEFAULT_CONTEXT_WINDOW_TOKENS
  })
  if (!usage || usage.windowTokens === null || usage.percentage === null) {
    return null
  }
  if (usage.usedTokens > usage.windowTokens) {
    return null
  }
  return {
    usedTokens: usage.usedTokens,
    windowTokens: usage.windowTokens,
    percentage: usage.percentage,
    estimated: false,
    rows: []
  }
}
