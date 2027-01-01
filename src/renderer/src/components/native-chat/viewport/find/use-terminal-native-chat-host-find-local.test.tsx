// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'

const callRuntimeRpc = vi.fn()
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: (...args: unknown[]) => callRuntimeRpc(...args)
}))

import {
  terminalNativeChatFindItems,
  useTerminalNativeChatHostFind
} from './use-terminal-native-chat-host-find-local'

function message(id: string, order?: number): NativeChatMessage {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the hook reads only id, role and transcript order.
  return {
    id,
    role: 'assistant',
    blocks: [],
    transcriptOrder: order
  } as unknown as NativeChatMessage
}

describe('terminal chat Find over the whole transcript (local)', () => {
  it('places each read row by its transcript order and leaves rows on their way out', () => {
    expect(
      terminalNativeChatFindItems([message('a', 100), message('pending')]).map((item) => [
        item.itemId,
        item.sequence
      ])
    ).toEqual([['a', 100]])
  })

  it('asks the host that holds the transcript, a paired one by its environment', async () => {
    callRuntimeRpc.mockResolvedValue({ totalMatches: 0 })
    const session = {
      messages: [message('a', 100)],
      hasMore: false,
      loadEarlier: vi.fn()
    }
    const { result } = renderHook(() =>
      useTerminalNativeChatHostFind({
        agent: 'claude',
        sessionId: 's1',
        transcriptPath: '/t/s1.jsonl',
        runtimeEnvironmentId: 'box-1',
        session
      })
    )
    const signal = new AbortController().signal
    await result.current!.search({ query: 'needle' }, signal)
    expect(callRuntimeRpc).toHaveBeenCalledWith(
      { kind: 'environment', environmentId: 'box-1' },
      'nativeChat.findInTranscript',
      { agent: 'claude', sessionId: 's1', transcriptPath: '/t/s1.jsonl', query: 'needle' },
      { signal, abortableLocal: true }
    )
  })

  it('loads earlier pages until the hit row is read, and stops when none are left', async () => {
    let session = {
      messages: [message('c', 300)],
      hasMore: true,
      loadEarlier: vi.fn(async () => {
        session = {
          ...session,
          messages: [
            message(`p${session.messages.length}`, 300 - 100 * session.messages.length),
            ...session.messages
          ],
          hasMore: session.messages.length < 2
        }
        rerender()
        return 'applied' as const
      })
    }
    const { result, rerender } = renderHook(() =>
      useTerminalNativeChatHostFind({
        agent: 'claude',
        sessionId: 's1',
        runtimeEnvironmentId: null,
        session
      })
    )
    // The pages render on their own, as the live session's do: the hook waits for them.
    expect(
      await result.current!.openAt({ itemId: 'hit', sequence: 150, occurrence: 0, index: 0 })
    ).toBe(true)
    expect(session.loadEarlier).toHaveBeenCalledTimes(2)
    expect(
      await result.current!.openAt({ itemId: 'hit', sequence: 5, occurrence: 0, index: 0 })
    ).toBe(false)
  })

  it('offers no whole-chat Find before the chat has a session', () => {
    const { result } = renderHook(() =>
      useTerminalNativeChatHostFind({
        agent: 'claude',
        sessionId: null,
        runtimeEnvironmentId: null,
        session: { messages: [], hasMore: false, loadEarlier: vi.fn() }
      })
    )
    expect(result.current).toBeNull()
  })
})
