import { isQuietBotResult } from '../../bot-quiet-result'
import type { AgentStatusEntry } from '../contracts/agent-status-types'
import { agentMainAgentVerdict } from './agent-main-agent-verdict'

/** A turn that finished well with only the silent marker (a bot's `NO_REPLY`) told the user nothing:
 *  it brings no card to the Inbox, makes nothing unread and never shows as a reply. A failure or an
 *  interruption still does. */
export function isQuietTurnEnd(
  entry: Pick<AgentStatusEntry, 'state' | 'lastAssistantMessage' | 'interrupted' | 'mainAgent'>
): boolean {
  if (entry.state !== 'done' || !entry.lastAssistantMessage) {
    return false
  }
  const verdict = agentMainAgentVerdict(entry)
  return (verdict === null || verdict === 'success') && isQuietBotResult(entry.lastAssistantMessage)
}
