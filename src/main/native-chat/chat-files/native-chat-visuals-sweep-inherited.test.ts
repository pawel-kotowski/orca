import { mkdirSync, mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { nativeChatScratchFolderFor } from '../conversation-files/native-chat-scratch-folder'
import { createChatFileCleanup, type ChatFileCleanupRecord } from './chat-file-cleanup'

function setUp(held: string[]) {
  const stateDirectory = mkdtempSync(join(tmpdir(), 'sweep-'))
  const inherited = nativeChatScratchFolderFor(stateDirectory, 'old-chat')
  const orphan = nativeChatScratchFolderFor(stateDirectory, 'gone-chat')
  mkdirSync(inherited, { recursive: true })
  mkdirSync(orphan, { recursive: true })
  const cleanup = createChatFileCleanup({
    stateDirectory,
    // The old chat is deleted; the chat that took its conversation over is held.
    listHeldSessionIds: () => held,
    scratchSource: (id) => (id === 'new-chat' ? 'old-chat' : id),
    listRecords: () => [],
    getRecord: () => null,
    hasLiveChild: () => false,
    serialize: (_sessionId, task) => task(),
    deleteSessionCheckpoints: async () => {},
    logger: { warn: () => {}, error: () => {} }
  })
  return { cleanup, inherited, orphan }
}

const record = (sessionId: string): ChatFileCleanupRecord => ({
  sessionId,
  provider: 'claude',
  lease: {
    sessionId,
    runtimeKind: 'native',
    runtimeFence: 1,
    unreconciled: false,
    claimStatus: 'released',
    ownerProcess: null,
    reservedSpawnToken: null,
    handoffStage: null,
    handoffOperationId: null,
    provenHandleLinkId: null,
    deathEvidence: null,
    lastRenewedAt: 0,
    leaseDeadlineAt: 0,
    claimKeyId: 'test-claim'
  }
})

describe('inherited scratch folders', () => {
  it('the sweep keeps the folder a live chat inherited after the chat it came from was deleted', async () => {
    const { cleanup, inherited, orphan } = setUp(['new-chat'])
    await cleanup.sweep()
    expect(existsSync(inherited)).toBe(true)
    expect(existsSync(orphan)).toBe(false)
  })

  it('deleting the old chat keeps the folder the chat that took it over still uses', async () => {
    const { cleanup, inherited, orphan } = setUp(['new-chat'])
    await cleanup.chatForgotten(record('old-chat'))
    await cleanup.chatForgotten(record('gone-chat'))
    expect(existsSync(inherited)).toBe(true)
    expect(existsSync(orphan)).toBe(false)
  })

  it('deleting a chat nobody took over removes its folder', async () => {
    const { cleanup, inherited } = setUp([])
    await cleanup.chatForgotten(record('old-chat'))
    expect(existsSync(inherited)).toBe(false)
  })
})
