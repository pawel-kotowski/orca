import type { NativeChatConversationSummary } from '../../../../shared/native-chat/transcript/native-chat-conversation-summary'
import type { AgentPaneThread } from './threads/activity-thread-types'
import { isQuietTurnEnd } from '../../../../shared/agent-status/lifecycle/agent-quiet-turn'

/**
 * A card whose transcript Orca cannot read (a closed or finished session, another agent) still
 * draws as every other card, from its status: the last prompt, and the agent's last words as its
 * answer or, while it works, as where it is (Paweł, 2026-11-09: "some cards in activity view have
 * different style"). So the card-part switches and the corner slot apply to it too.
 */
export function activityThreadFallbackSummary(
  thread: AgentPaneThread
): NativeChatConversationSummary {
  const own = thread.currentAgentEntry ?? thread.paneEntry ?? null
  // A silent turn is no news: the card keeps the turn before it.
  const entry = (own && isQuietTurnEnd(own) ? thread.latestEvent?.entry : own) ?? own
  const prompt = entry?.prompt?.trim() || thread.paneTitle.trim() || null
  const words = entry && !isQuietTurnEnd(entry) ? entry.lastAssistantMessage?.trim() : ''
  const said = words || thread.responsePreview.trim() || null
  const working = thread.currentAgentState !== null
  return {
    firstPrompt: prompt,
    lastPrompt: prompt,
    lastPromptAt: null,
    steps: working && said ? [{ kind: 'said', text: said }] : [],
    finalAnswer: working ? null : said
  }
}
