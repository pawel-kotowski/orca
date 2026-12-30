import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgentShowResult } from '../../../shared/agent-conversations/agent-conversation-contracts'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import { agentHookServer } from '../../agent-hooks/server/agent-hook-server'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { deleteOrcaChat } from '../../native-chat/chat-deletion/orca-chat-delete'
import {
  attachStoreHost,
  deleteRuntime,
  NOW,
  releasedChat
} from '../agent-session/records/agent-session-past-conversations.test-fixture'
import { seedTestAgentSessionRecordStore } from '../agent-session/records/agent-session-record-store-persistence.test-fixture'
import {
  closeTestAgentSessionRecordStores,
  openTestAgentSessionRecordStore
} from '../agent-session/records/agent-session-record-store-test-harness'
import { RpcDispatcher } from '../rpc/dispatcher'
import { AGENT_CONVERSATION_METHODS } from '../rpc/methods/agent-conversations/agent-conversation-methods'
import { createOrchestrationRpcHarness } from '../rpc/methods/orchestration/rpc-test-harness'

const CHAT = '11111111-1111-4111-8111-111111111111'
const NEXT = '22222222-2222-4222-8222-222222222222'
const LAST = '33333333-3333-4333-8333-333333333333'
const h = createOrchestrationRpcHarness()
const directories: string[] = []

afterEach(async () => {
  setStructuredAgentSessionHost(null)
  h.cleanup()
  await closeTestAgentSessionRecordStores()
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
  vi.restoreAllMocks()
})

const chat = (id: string, overrides: Partial<AgentSessionRecord> = {}) =>
  releasedChat(id, 'claude', [`native-${id}`], overrides)

const clearedTo = (id: string, replacementSessionId: string) =>
  chat(id, {
    conversationCommand: {
      command: 'clear',
      phase: 'committed',
      state: 'completed',
      replacementSessionId,
      operationId: 'op',
      callerKey: 'caller'
    }
  })

/** What a fresh Orca finds on disk: no chat host yet, so no chat has a status row. */
async function afterStart(
  records: AgentSessionRecord[],
  tabs: string[] | null,
  options: { background?: string[]; settled?: false } = {}
) {
  const directory = mkdtempSync(join(tmpdir(), 'orca-agent-open-'))
  directories.push(directory)
  await seedTestAgentSessionRecordStore(directory, {
    records,
    ...(tabs
      ? { sessionTabs: tabs.map((sessionId) => ({ tabId: `tab-${sessionId}`, sessionId })) }
      : {})
  })
  if (options.settled !== false) {
    const writer = await openTestAgentSessionRecordStore(directory)
    await writer.backfillBackgroundSessions(({ sessionId }) =>
      (options.background ?? []).includes(sessionId)
    )
    await closeTestAgentSessionRecordStores()
  }
  const store = await openTestAgentSessionRecordStore(directory)
  const { runtime } = h.setup(false)
  vi.spyOn(runtime.parts.bots.records, 'list').mockReturnValue([])
  vi.spyOn(runtime.parts.host, 'openAgentSessionRecordStore').mockResolvedValue(store)
  vi.spyOn(agentHookServer, 'isTerminalAgentId').mockResolvedValue(false)
  vi.spyOn(agentHookServer, 'terminalAgentIdsOfProviderSession').mockResolvedValue([])
  const dispatcher = new RpcDispatcher({ runtime, methods: AGENT_CONVERSATION_METHODS })
  const show = async (id = CHAT) => {
    const response = await dispatcher.dispatch({
      id: 'rpc',
      authToken: 'test-token',
      method: 'agent.show',
      params: { id: `orca_session_id:${id}` }
    })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: agent.show answers with this result.
    return response.ok ? (response.result as AgentShowResult) : response.error.code
  }
  return { store, show }
}

it('says a chat with a saved tab is open just after a start, before it has a status row', async () => {
  const { show } = await afterStart([chat(CHAT)], [CHAT])
  expect(await show()).toMatchObject({ kind: 'chat', places: [], open: true })
})

it('says a chat whose agent the idle sweep ended is open', async () => {
  const record = chat(CHAT)
  const { show } = await afterStart(
    [
      {
        ...record,
        lease: {
          ...record.lease,
          deathEvidence: {
            kind: 'exit-observed',
            detail: 'idle',
            observedAt: NOW,
            ownerFence: 2,
            evictedIdle: true
          }
        }
      }
    ],
    [CHAT]
  )
  expect(await show()).toMatchObject({ open: true })
})

it('says a chat that was never started is open', async () => {
  const { show } = await afterStart([chat(CHAT, { providerHandleChain: [] })], [CHAT])
  expect(await show()).toMatchObject({ open: true })
})

it.each([
  ['the first session', [CHAT]],
  ['a session in between', [NEXT]],
  ['the running session', [LAST]]
])('follows /clear: open while %s has the tab', async (_name, tabs) => {
  const { show } = await afterStart(
    [clearedTo(CHAT, NEXT), clearedTo(NEXT, LAST), chat(LAST)],
    tabs
  )
  for (const id of [CHAT, NEXT, LAST]) {
    expect(await show(id)).toMatchObject({ orcaSessionId: CHAT, open: true })
  }
})

it('says a chat is closed after /clear once no session of it has a tab', async () => {
  const { store, show } = await afterStart([clearedTo(CHAT, NEXT), chat(NEXT)], [CHAT, NEXT])
  await store.setSessionTabVisibility(NEXT, false)
  expect(await show()).toMatchObject({ open: true })
  await store.setSessionTabVisibility(CHAT, false)
  expect(await show()).toMatchObject({ open: false })
})

it('says a chat that works on in the background is open', async () => {
  const { show } = await afterStart([chat(CHAT)], [], { background: [CHAT] })
  expect(await show()).toMatchObject({ open: true })
})

it('says a chat is closed once a person closed its tab', async () => {
  const { store, show } = await afterStart([chat(CHAT)], [CHAT])
  await store.setSessionTabVisibility(CHAT, false)
  expect(await show()).toMatchObject({ places: [], open: false })
})

it.each([
  ['its tabs are not recorded yet', null, { settled: false }],
  ['the background list is not settled yet', [], { settled: false }]
] as const)('never says closed while %s', async (_name, tabs, options) => {
  const { show } = await afterStart([chat(CHAT)], tabs && [...tabs], options)
  expect(await show()).toMatchObject({ open: null })
})

it('never says closed while a newer build writes the store', async () => {
  const { store, show } = await afterStart([chat(CHAT)], [])
  vi.spyOn(store, 'readOnly', 'get').mockReturnValue(true)
  expect(await show()).toMatchObject({ open: null })
})

it('never says closed while the next session of a /clear is unknown', async () => {
  const { show } = await afterStart([clearedTo(CHAT, NEXT)], [])
  expect(await show()).toMatchObject({ open: null })
})

it('refuses a deleted chat instead of calling it closed', async () => {
  const { store, show } = await afterStart([chat(CHAT)], [CHAT])
  attachStoreHost(store)
  expect(await deleteOrcaChat(deleteRuntime, CHAT)).toEqual({ outcome: 'deleted' })
  setStructuredAgentSessionHost(null)
  expect(await show()).toBe('agent_unknown')
})
