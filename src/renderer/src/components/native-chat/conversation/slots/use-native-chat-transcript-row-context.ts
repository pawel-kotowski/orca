import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { nativeChatToolStepsOpen } from '../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { agentHostName } from '../../../../../../shared/agent-launch/catalog/agent-host-name'
import type { NativeChatLiveSession } from '../../session/terminal/read/native-chat-live-session-contract'
import type { NativeChatTranscriptRowContext } from '../../messages/rows/NativeChatTranscriptRow'
import type { StructuredAgentSessionHostWork } from '../../session/structured/use-structured-agent-session-transport-state'

type NativeChatTranscriptRowContextInput = Omit<
  NativeChatTranscriptRowContext,
  | 'agentName'
  | 'hostAgentName'
  | 'actionablePromptIds'
  | 'timedRows'
  | 'heldTextSession'
  | 'savesAsRepliesGrow'
> & {
  session: Pick<NativeChatLiveSession, 'agent' | 'sessionId'>
  hostWork: StructuredAgentSessionHostWork | undefined
}

export function useNativeChatTranscriptRowContext({
  session: { agent, sessionId },
  turnBot,
  hostWork,
  expandSignal,
  revealedDiff,
  taskListPredecessors,
  expandedTurnIds,
  latestTurnKey,
  deliveryNotices,
  runtimeContext,
  structuredAttachments,
  onToggleExpandedTurn,
  onOpenSubagent,
  onScrollMessageToTop,
  readerAtEnd,
  onRevealDiff
}: NativeChatTranscriptRowContextInput): NativeChatTranscriptRowContext {
  // Why: "Show every tool step" opens each run the same way an expand request does.
  const toolStepsOpen = useAppStore((state) => nativeChatToolStepsOpen(state.settings))
  return useMemo<NativeChatTranscriptRowContext>(
    () => ({
      turnBot,
      agentName: structuredAgentLabel(agent),
      hostAgentName: agentHostName(agent),
      heldTextSession: sessionId ?? undefined,
      savesAsRepliesGrow: agent === 'claude' || agent === 'codex',
      actionablePromptIds: hostWork?.actionablePromptIds,
      expandSignal: expandSignal || toolStepsOpen,
      revealedDiff,
      taskListPredecessors,
      expandedTurnIds,
      latestTurnKey,
      deliveryNotices,
      runtimeContext,
      structuredAttachments,
      onToggleExpandedTurn,
      onOpenSubagent,
      onScrollMessageToTop,
      readerAtEnd,
      onRevealDiff
    }),
    [
      agent,
      sessionId,
      turnBot,
      hostWork,
      expandSignal,
      toolStepsOpen,
      expandedTurnIds,
      latestTurnKey,
      deliveryNotices,
      onRevealDiff,
      revealedDiff,
      runtimeContext,
      structuredAttachments,
      onScrollMessageToTop,
      readerAtEnd,
      taskListPredecessors,
      onOpenSubagent,
      onToggleExpandedTurn
    ]
  )
}
