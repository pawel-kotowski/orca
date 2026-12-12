// Which of a chat's open background work keeps its agent on the old account when the chat moves
// to another one (the chat's account switch, `orca chat login`, a send after either).
import type { AgentChildWorkKind } from '../../../../shared/agent-status/child-work/agent-status-child-work'

/** Background shells and monitors run until stopped, often for good (a watcher), so they never
 *  hold a move once the main agent's turn is over: the old agent stops and they end with it.
 *  A subagent or workflow is the agent's own work in progress and holds the move, unless the old
 *  account is spent (stopped at its usage limit or signed out), where it cannot go on either. */
export function childWorkHoldsAccountMove(
  openKinds: Iterable<AgentChildWorkKind>,
  spent: boolean
): boolean {
  if (spent) {
    return false
  }
  for (const kind of openKinds) {
    if (kind !== 'command' && kind !== 'monitor') {
      return true
    }
  }
  return false
}
