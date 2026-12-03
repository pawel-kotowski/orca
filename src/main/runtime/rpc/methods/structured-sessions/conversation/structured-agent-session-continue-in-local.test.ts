import { describe, expect, it } from 'vitest'
import { continueInRefusal } from './structured-agent-session-continue-in'
import { clearCommandFields } from '../../../../../native-chat/agent-session-wire/operations/structured-conversation-command'
import {
  clearedInto,
  resolveLineageRunningSession
} from '../../../../orchestration/addressing/session-lineage/structured-session-lineage'
import type { AgentSessionConversationView } from '../../../../../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'

const OLD = 'old-chat-0001'
const NEW = 'new-chat-0002'
const location = (workspaceId = 'repo::/w/one') =>
  ({
    executionHostId: 'local',
    wslDistro: null,
    workspaceId,
    workspaceKind: 'git-worktree'
  }) as const

function chat(
  sessionId: string,
  more: Partial<AgentSessionConversationView> = {}
): AgentSessionConversationView {
  return {
    sessionId,
    location: location(),
    provider: 'claude',
    ...more
  } as never
}

const wentOnIn = (to: string) =>
  ({
    command: 'clear',
    phase: 'committed',
    state: 'completed',
    replacementSessionId: to,
    operationId: 'op',
    callerKey: 'caller'
  }) as const

describe('orca chat continue', () => {
  it('takes a chat of the same workspace that has not gone on elsewhere', () => {
    expect(continueInRefusal(chat(OLD), chat(NEW, { provider: 'antigravity' }))).toBeNull()
  })

  it('refuses a missing chat, itself, another workspace and a chat that already went on', () => {
    expect(continueInRefusal(null, chat(NEW))).toMatch(/no chat with this session id/)
    expect(continueInRefusal(chat(OLD), null)).toMatch(/--to session id/)
    expect(continueInRefusal(chat(OLD), chat(OLD))).toMatch(/itself/)
    expect(continueInRefusal(chat(OLD), chat(NEW, { location: location('repo::/w/two') }))).toMatch(
      /another workspace/
    )
    expect(
      continueInRefusal(chat(OLD, { conversationCommand: wentOnIn('x-chat-0003') }), chat(NEW))
    ).toMatch(/already went on in x-chat-0003/)
    expect(
      continueInRefusal(chat(OLD), chat(NEW, { conversationCommand: wentOnIn('x-chat-0003') }))
    ).toMatch(/--to chat already went on/)
  })

  it('fingerprints the chat it goes on in, and a plain /clear as before', () => {
    expect(clearCommandFields({ command: 'clear' })).toEqual({
      command: 'clear'
    })
    expect(clearCommandFields({ command: 'clear', continuedIn: NEW })).toEqual({
      command: 'clear',
      continuedIn: NEW
    })
  })

  it('a worker’s lineage walks from the old chat to the one it went on in, over any agent', () => {
    const records = new Map([
      [OLD, chat(OLD, { conversationCommand: wentOnIn(NEW) })],
      [NEW, chat(NEW, { provider: 'antigravity' })]
    ])
    expect(clearedInto(records.get(OLD)!)).toBe(NEW)
    const running = resolveLineageRunningSession(
      { getRecord: (id) => records.get(id) ?? null },
      OLD
    )
    expect(running.kind).toBe('here')
    expect(running.kind === 'here' && running.sessionId).toBe(NEW)
    expect(running.kind === 'here' && running.record.provider).toBe('antigravity')
    expect(running.lineage).toEqual([OLD, NEW])
  })
})
