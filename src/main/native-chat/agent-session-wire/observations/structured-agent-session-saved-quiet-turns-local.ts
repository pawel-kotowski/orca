import type { AgentSessionConversationView } from '../../../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import { isBotGroupMemberSession } from '../../../../shared/bots/groups/bot-group'
import type { StructuredAgentSessionHostDeps } from '../host/structured-agent-session-host-types'

type Deps = Pick<StructuredAgentSessionHostDeps, 'logger'> &
  Partial<Pick<StructuredAgentSessionHostDeps, 'journalDatabase' | 'isBotHome'>> & {
    store: { getConversation: (id: string) => AgentSessionConversationView | undefined | null }
  }

/** Bot chats whose saved last turn, written before the quiet mark was saved with it, was a quiet
 *  turn: read once from each chat's journal at start, so a restart does not bring it back. */
export async function savedQuietTurnsFromJournal(
  deps: Deps,
  ids: readonly string[]
): Promise<Set<string>> {
  const quiet = new Set<string>()
  const db = deps.journalDatabase
  if (!db || db.isClosed) {
    return quiet
  }
  await Promise.all(
    ids.map(async (sessionId) => {
      const record = deps.store.getConversation(sessionId)
      const turn = record?.lastTurn
      if (
        !record ||
        turn?.state !== 'settled' ||
        turn.outcome !== 'success' ||
        'quiet' in turn ||
        !(deps.isBotHome?.(record.location.workspaceId) || isBotGroupMemberSession(sessionId))
      ) {
        return
      }
      try {
        const read = await db.readers.point({
          sessionId,
          operation: { kind: 'status-state', currentFence: record.currentFence, botSession: true }
        })
        if (read.kind === 'status-state' && read.status.quietAnswer === true) {
          quiet.add(sessionId)
        }
      } catch (error) {
        deps.logger.warn('reading a saved chat turn failed', { scope: 'saved-status', error })
      }
    })
  )
  return quiet
}

export function withQuietLastTurn(
  record: AgentSessionConversationView
): AgentSessionConversationView {
  return record.lastTurn ? { ...record, lastTurn: { ...record.lastTurn, quiet: true } } : record
}
