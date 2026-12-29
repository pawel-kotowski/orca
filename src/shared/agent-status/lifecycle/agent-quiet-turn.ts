import { isQuietBotResult } from '../../bot-quiet-result'
import type { AgentStatusEntry } from '../contracts/agent-status-types'
import { agentMainAgentVerdict } from './agent-main-agent-verdict'

/** A turn that finished well with only the silent marker (a bot's `NO_REPLY`) told the user nothing:
 *  it brings no card to the Inbox, makes nothing unread and never shows as a reply. A failure or an
 *  interruption still does. */
export function isQuietTurnEnd(
  entry: Pick<
    AgentStatusEntry,
    'state' | 'lastAssistantMessage' | 'interrupted' | 'mainAgent' | 'quietTurn'
  >
): boolean {
  if (entry.state !== 'done') {
    return false
  }
  const verdict = agentMainAgentVerdict(entry)
  if (verdict !== null && verdict !== 'success') {
    return false
  }
  // A chat's host decides it from the turn itself and shows the reply before it instead of the
  // marker; a hook row only has the reply.
  return (
    entry.quietTurn === true ||
    (!!entry.lastAssistantMessage && isQuietBotResult(entry.lastAssistantMessage))
  )
}
