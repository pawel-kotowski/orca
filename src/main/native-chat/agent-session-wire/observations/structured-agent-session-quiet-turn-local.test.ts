import { describe, expect, it } from 'vitest'
import type { AgentJournalItemBody } from '#shared/agent-session/journal/agent-session-journal-types'
import { pickParsedAgentStatusPayload } from '#shared/agent-status/contracts/agent-status-types'
import Database from '../../../sqlite/sync-database'
import { JournalSqlScope } from '../../agent-session-journal/chat-reads/journal-sql-scope'
import { runJournalTransaction } from '../../agent-session-journal/database/journal-database'
import { migrateJournalDomainSchema } from '../../agent-session-journal/database/journal-domain-schema'
import { writeJournalDomainCurrentItem } from '../../agent-session-journal/items/journal-domain-current-item'
import { JournalSqlStatusContext } from '../../agent-session-journal/status/journal-sql-status-context'
import { readJournalSqlStatusState } from '../../agent-session-journal/status/journal-sql-status-state'
import type { AgentSessionLastTurn } from '#shared/agent-session/lifecycle/records/agent-session-last-turn'
import {
  savedStructuredAgentSessionStatus,
  StructuredAgentSessionSavedStatus
} from './structured-agent-session-saved-status'
import { structuredAgentSessionStatusSummary } from './structured-agent-session-status-summary'
import { withHostTurnEnd } from './structured-agent-session-turn-end-policy'
import {
  savedQuietTurnsFromJournal,
  withQuietLastTurn
} from './structured-agent-session-saved-quiet-turns-local'
import { readJournalSqlPoint } from '../../agent-session-journal/journal-sql-point-read'
import type { JournalSqlPointRead } from '../../agent-session-journal/journal-sql-point-read-types'
import type { AgentSessionConversationView } from '#shared/agent-session/lifecycle/leases/agent-session-conversation-view'

// Local (glass build): a bot's Home chat turn that ends with only NO_REPLY is no news. Its status
// row must say so: the host already swaps the marker for an earlier line, so the reply alone no
// longer shows that the turn was silent. The rows follow a real scheduled run (2026-12-29).

const target = { sessionId: 'chat', epoch: 'epoch' }
const user = (text: string): AgentJournalItemBody => ({
  kind: 'message',
  role: 'user',
  blocks: [{ type: 'text', text }]
})
const said = (role: 'assistant' | 'reasoning', text: string): AgentJournalItemBody => ({
  kind: 'message',
  role,
  blocks: [{ type: 'text', text }]
})
const turn = (turnId: string, userItemId: string): AgentJournalItemBody => ({
  kind: 'turn',
  turnId,
  userItemId,
  state: 'completed',
  outcome: 'success',
  completedAt: 1
})
const bash = (callId: string): AgentJournalItemBody => ({
  kind: 'tool-call',
  callId,
  name: 'Bash',
  input: { command: 'orca bot item show 9' },
  state: 'completed'
})

const answer = 'All of this is finished: both chatbot fixes are live on the test site.'
const narration =
  'No comments and no edits since 1 December, so no new answers. Renewing the reminder.'

function botChat() {
  const db = new Database(':memory:')
  migrateJournalDomainSchema(db)
  db.exec(`INSERT INTO journal_chat_state(session_id,workspace_id,epoch,last_sequence,highest_fence)
    VALUES('chat','workspace','epoch',0,1)`)
  let sequence = 0
  const write = (itemId: string, body: AgentJournalItemBody, turnItemId?: string): void =>
    runJournalTransaction(db, () => {
      sequence += 1
      writeJournalDomainCurrentItem(db, target, {
        item: {
          itemId,
          sequence,
          revision: 1,
          observedAt: sequence,
          turnScope: turnItemId ? { kind: 'turn', turnItemId } : { kind: 'thread' },
          body
        },
        hidden: false,
        ownerFence: 1
      })
    })
  write('user-1', user('Ship both fixes to test.'))
  write('turn-1', turn('turn-1', 'user-1'))
  write('tool-1', bash('call-1'), 'turn-1')
  write('reply-1', said('assistant', answer), 'turn-1')
  const summary = () => {
    const state = withHostTurnEnd(
      readJournalSqlStatusState(
        new JournalSqlStatusContext(new JournalSqlScope(db, 'chat', 'epoch')),
        1,
        undefined,
        true
      )
    )
    return structuredAgentSessionStatusSummary({
      sessionId: 'chat',
      session: {
        params: {
          location: {
            executionHostId: 'local',
            workspaceId: 'workspace',
            workspaceKind: 'folder',
            wslDistro: null
          },
          provider: 'claude'
        }
      },
      lastActivityAt: sequence,
      record: null,
      state,
      stopping: false,
      childWork: {},
      namingFailure: undefined,
      now: () => sequence
    })
  }
  return { db, write, summary }
}

describe('a bot chat turn that ends with only NO_REPLY (local)', () => {
  it('is published as a quiet turn, while its reply is an earlier line', () => {
    const { db, write, summary } = botChat()
    try {
      expect(summary().quietTurn).toBeUndefined()
      write('user-2', user('[Orca sent this automation run. No person sent a new message.]'))
      write('turn-2', turn('turn-2', 'user-2'))
      write('tool-2', bash('call-2'), 'turn-2')
      write('think-2', said('reasoning', 'I’m skipping the comments.'), 'turn-2')
      write('tool-3', bash('call-3'), 'turn-2')
      write('reply-2', said('assistant', narration), 'turn-2')
      write('tool-4', bash('call-4'), 'turn-2')
      write('reply-3', said('assistant', 'NO_REPLY'), 'turn-2')

      const quiet = summary()
      // The cause: no marker for a reader to see, so the row read as a fresh answer.
      expect(quiet.lastAssistantMessage).not.toContain('NO_REPLY')
      expect(quiet).toMatchObject({ status: 'idle', turnOutcome: 'success', quietTurn: true })

      write('user-3', user('What changed?'))
      write('turn-3', turn('turn-3', 'user-3'))
      write('reply-4', said('assistant', 'Two tickets moved.'), 'turn-3')
      expect(summary().quietTurn).toBeUndefined()
    } finally {
      db.close()
    }
  })

  it('stays quiet in the saved record a restart reads', async () => {
    const { db, write, summary } = botChat()
    let lastTurn: AgentSessionLastTurn | undefined
    try {
      write('user-2', user('[Orca sent this automation run. No person sent a new message.]'))
      write('turn-2', turn('turn-2', 'user-2'))
      write('reply-2', said('assistant', narration), 'turn-2')
      write('tool-2', bash('call-2'), 'turn-2')
      write('reply-3', said('assistant', 'NO_REPLY'), 'turn-2')
      const saver = new StructuredAgentSessionSavedStatus(
        () =>
          ({
            store: {
              getRecord: () => undefined,
              updateRecord: async (_id: string, command: { lastTurn?: AgentSessionLastTurn }) => {
                lastTurn = command.lastTurn
              }
            },
            logger: { warn: () => {} }
          }) as never
      )
      saver.observe(summary())
      await saver.drain()
    } finally {
      db.close()
    }
    const saved = savedStructuredAgentSessionStatus(
      {
        sessionId: 'chat',
        location: {
          executionHostId: 'local',
          workspaceId: 'workspace',
          workspaceKind: 'folder',
          wslDistro: null
        },
        provider: 'claude',
        createdAt: 1,
        providerHandleChain: [],
        lastTurn
      } as unknown as Parameters<typeof savedStructuredAgentSessionStatus>[0],
      undefined,
      true
    )
    expect(saved).toMatchObject({ status: 'idle', turnOutcome: 'success', quietTurn: true })
  })

  it('reads a quiet turn saved before the mark was saved from the journal at start', async () => {
    const { db, write } = botChat()
    try {
      write('user-2', user('[Orca sent this automation run. No person sent a new message.]'))
      write('turn-2', turn('turn-2', 'user-2'))
      write('reply-2', said('assistant', narration), 'turn-2')
      write('tool-2', bash('call-2'), 'turn-2')
      write('reply-3', said('assistant', 'NO_REPLY'), 'turn-2')
      // As an older build saved it: the reply an earlier line, no quiet mark.
      const record = {
        sessionId: 'chat',
        location: {
          executionHostId: 'local',
          workspaceId: 'bot-home',
          workspaceKind: 'folder',
          wslDistro: null
        },
        provider: 'claude',
        createdAt: 1,
        providerHandleChain: [],
        lastTurn: { state: 'settled', at: 5, outcome: 'success', reply: narration }
      } as unknown as AgentSessionConversationView
      const journalDatabase = {
        isClosed: false,
        readers: { point: async (request: JournalSqlPointRead) => readJournalSqlPoint(db, request) }
      }
      const deps = {
        logger: { warn: () => {} },
        journalDatabase,
        isBotHome: (workspaceId: string) => workspaceId === 'bot-home',
        store: { getConversation: () => record }
      } as never
      const quiet = await savedQuietTurnsFromJournal(deps, ['chat'])
      expect([...quiet]).toEqual(['chat'])
      expect(
        savedStructuredAgentSessionStatus(withQuietLastTurn(record), undefined, true)
      ).toMatchObject({
        quietTurn: true
      })

      write('user-3', user('What changed?'))
      write('turn-3', turn('turn-3', 'user-3'))
      write('reply-4', said('assistant', 'Two tickets moved.'), 'turn-3')
      expect([...(await savedQuietTurnsFromJournal(deps, ['chat']))]).toEqual([])
    } finally {
      db.close()
    }
  })

  it('reaches status readers through the row fields every listener copies', () => {
    expect(
      pickParsedAgentStatusPayload({ state: 'done', prompt: '', quietTurn: true }).quietTurn
    ).toBe(true)
  })
})
