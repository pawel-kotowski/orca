import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { AgentJournalRenderItem } from '../../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import type {
  NativeChatFindHit,
  NativeChatFindInput,
  NativeChatFindResult
} from '../../../../../../shared/native-chat/find/native-chat-session-find'
import { resolveNativeChatTranscriptAgent } from '../../../../../../shared/native-chat/native-chat-agent-support'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import type { NativeChatHostFind } from './native-chat-host-find'

type HistorySession = Pick<
  NativeChatLiveSession,
  'messages' | 'hasMore' | 'loadEarlier' | 'returnToLive'
>

/** A transcript row as the Find merge reads it: its message id, and its transcript order as the
 *  place the host counts it at. Rows still on their way (no transcript order) are left out, so
 *  their matches count as drawn-only ones. */
export function terminalNativeChatFindItems(
  messages: readonly NativeChatMessage[]
): AgentJournalRenderItem[] {
  const items: AgentJournalRenderItem[] = []
  for (const message of messages) {
    const sequence = message.transcriptOrder
    if (!Number.isSafeInteger(sequence) || sequence! < 0) {
      continue
    }
    items.push({
      itemId: message.id,
      revision: 0,
      sequence: sequence!,
      observedAt: 0,
      // A row read from the transcript is written whole; the merge reads only the role.
      body: { kind: 'message', role: message.role, blocks: [] }
    })
  }
  return items
}

function oldestOrder(messages: readonly NativeChatMessage[]): number | undefined {
  for (const message of messages) {
    if (Number.isSafeInteger(message.transcriptOrder)) {
      return message.transcriptOrder
    }
  }
  return undefined
}

/** Resolves once the view has rendered a newer session than `shown`, or the search stopped. */
async function nextSession(
  latest: { current: HistorySession },
  shown: HistorySession,
  signal: AbortSignal | undefined
): Promise<void> {
  while (latest.current === shown && !signal?.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 16))
  }
}

/**
 * Local (glass build): Find over a terminal-backed chat's whole transcript, as upstream's
 * structured chats have over their journal (#54126). The host that holds the transcript counts
 * it (`nativeChat.findInTranscript`); a hit in pages not read yet loads earlier pages until its
 * row draws. A host without the method answers method_not_found, and Find stays on screen.
 */
export function useTerminalNativeChatHostFind({
  agent,
  sessionId,
  transcriptPath,
  runtimeEnvironmentId,
  session
}: {
  agent: AgentType
  sessionId: string | null
  transcriptPath?: string | null
  runtimeEnvironmentId: string | null
  session: HistorySession
}): NativeChatHostFind | null {
  const latest = useRef(session)
  useLayoutEffect(() => {
    latest.current = session
  })
  const items = useMemo(() => terminalNativeChatFindItems(session.messages), [session.messages])
  const pagesByOrder = resolveNativeChatTranscriptAgent(agent) !== 'opencode'
  const search = useMemo(() => {
    if (!sessionId || !pagesByOrder) {
      return null
    }
    const target: RuntimeClientTarget = runtimeEnvironmentId
      ? { kind: 'environment', environmentId: runtimeEnvironmentId }
      : { kind: 'local' }
    return (input: NativeChatFindInput, signal: AbortSignal): Promise<NativeChatFindResult> =>
      callRuntimeRpc<NativeChatFindResult>(
        target,
        'nativeChat.findInTranscript',
        { agent, sessionId, ...(transcriptPath ? { transcriptPath } : {}), ...input },
        { signal, abortableLocal: true }
      )
  }, [agent, sessionId, transcriptPath, runtimeEnvironmentId, pagesByOrder])

  // A failed or unanswered host count falls back to counting the drawn rows, as structured chats do.
  const [response, setResponse] = useState<{ search: typeof search; available: boolean }>()
  const setHostAvailable = useCallback(
    (available: boolean) =>
      setResponse((last) =>
        last?.search === search && last.available === available ? last : { search, available }
      ),
    [search]
  )
  const localFallback = response?.search === search ? !response.available : false

  return useMemo(() => {
    if (!search) {
      return null
    }
    const openAt = async (
      { sequence }: NativeChatFindHit,
      signal?: AbortSignal
    ): Promise<boolean> => {
      let unchanged = 0
      for (;;) {
        if (signal?.aborted) {
          return false
        }
        const shown = latest.current
        const oldest = oldestOrder(shown.messages)
        if (oldest !== undefined && oldest <= sequence) {
          return true
        }
        if (!shown.hasMore) {
          return false
        }
        const result = await shown.loadEarlier()
        if (result === 'failed' || result === 'exhausted') {
          return oldestOrder(latest.current.messages)! <= sequence
        }
        if (result === 'unchanged') {
          if (++unchanged > 1) {
            return false
          }
          continue
        }
        // The page lands in a later render: read the session again once it has.
        await nextSession(latest, shown, signal)
      }
    }
    return {
      search,
      localFallback,
      setHostAvailable,
      // The host folds smart quotes and final sigma (terminal-chat-transcript-find-local.ts).
      foldSearchVariants: localFallback ? ('turkish-i' as const) : true,
      items,
      liveItems: items,
      openAt,
      returnToLive: () => latest.current.returnToLive?.()
    }
  }, [search, items, localFallback, setHostAvailable])
}
