import type { Bot } from '../../../../../shared/bot-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentSessionCancelResult } from '../../../../../shared/agent-session/agent-session-wire'
import type { StructuredAgentSubagentRoster } from '../../../../../shared/agent-session/view/structured-agent-session-subagent-roster'
import type { StructuredSessionBackgroundTasksView } from '../../../../../shared/agent-session/view/structured-session-background-tasks-view'
import type { StructuredPromptItem } from '../../../../../shared/agent-session/view/structured-agent-session-message-projection'
import { NativeChatStructuredSessionStatus } from '../tools/tasks/NativeChatStructuredSessionStatus'
import { useStructuredSessionTaskStop } from '../tools/tasks/use-structured-session-task-stop'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { useStructuredChatShellCommands } from '../native-chat-structured-shell-commands'
import { NativeChatStructuredActivityArea } from '../NativeChatStructuredActivityArea'
import { useWorkerDockColdSeed } from '../tools/tasks/dock/worker-dock-feed'
import { NativeChatStructuredDock } from './NativeChatStructuredDock'
import { useNativeChatOpenSubagent } from './native-chat-open-subagent'
import { NativeChatStructuredSubagentStop } from './NativeChatStructuredSubagentStop'
import { NativeChatSubagentSheetPromptSlot } from './NativeChatSubagentSheetLayer'
import { nativeChatWorkerApprovalParty } from '../worker-approvals/NativeChatWorkerApprovals'
import type { BotChatOpenQuestionsProp } from '../bot-items/BotChatOpenQuestionCard'
import { useBotChatOpenQuestions } from '../bot-items/use-bot-chat-open-questions'

/** A structured chat's agents strip and its subagent sheet, which share the strip's one Stop. */
export function useStructuredNativeChatSubagents({
  sessionId,
  target,
  paneKey,
  isVisible,
  controller,
  bot = null
}: {
  sessionId: string
  target: RuntimeClientTarget
  paneKey: string
  isVisible: boolean
  bot?: Bot | null
  controller: {
    subagentRoster?: StructuredAgentSubagentRoster
    backgroundTasks: StructuredSessionBackgroundTasksView
    stopBackgroundTask: (taskId?: string) => Promise<AgentSessionCancelResult | null>
    prompts: readonly StructuredPromptItem[]
    epoch: string | null
    contextClear: { clears: number }
    messages?: readonly NativeChatMessage[]
  }
}) {
  const openId = useNativeChatOpenSubagent(paneKey)?.agentId ?? null
  const stop = useStructuredSessionTaskStop(sessionId, controller)
  const prompt = controller.prompts[0]
  const background = controller.backgroundTasks
  useWorkerDockColdSeed(target, sessionId, isVisible, background.workerDock)
  const hasWork = Boolean(
    background.workerDock?.open ||
    background.tasks.length ||
    background.children?.length ||
    background.incomplete
  )
  const readCommands = useStructuredChatShellCommands(controller.messages)
  const renderStrip = (botQuestions?: BotChatOpenQuestionsProp) => (
    <NativeChatStructuredSessionStatus
      sessionId={sessionId}
      target={target}
      paneKey={paneKey}
      isVisible={isVisible}
      backgroundTasks={controller.backgroundTasks}
      stop={stop}
      currentAgentId={openId}
      readCommands={readCommands}
      botQuestions={botQuestions}
    />
  )
  const party = nativeChatWorkerApprovalParty({ sessionId })
  const chip = isVisible ? (
    <NativeChatStructuredDock
      part="chip"
      // Local: running work and a bot chat's open questions show in `activityLines` above the
      // message box, not as upstream's chip.
      hasWork={false}
      renderStrip={renderStrip}
      target={target}
      party={party}
      isVisible={isVisible}
    />
  ) : null
  const approvals = isVisible ? (
    <NativeChatStructuredDock
      part="approvals"
      hasWork={hasWork}
      target={target}
      party={party}
      isVisible={isVisible}
    />
  ) : null
  return {
    layer: {
      paneKey,
      // A rewind or a /clear replaces the conversation, which closes the sheet like a new session. Unknown while a
      // remounted chat reads its epoch again, which is no replacement.
      sessionKey:
        controller.epoch === null
          ? null
          : `${sessionId}:${controller.epoch}:${controller.contextClear.clears}`,
      stop:
        openId === null ? undefined : (
          <NativeChatStructuredSubagentStop
            agentId={openId}
            paneKey={paneKey}
            backgroundTasks={controller.backgroundTasks}
            stop={stop}
          />
        ),
      waiting: prompt === undefined ? undefined : (prompt.agentId ?? null)
    },
    /** Draws the chat's prompt card in the open subagent's sheet when that subagent is the one waiting. */
    promptSlot: (card: React.ReactNode) => (
      <NativeChatSubagentSheetPromptSlot agentId={prompt?.agentId}>
        {card}
      </NativeChatSubagentSheetPromptSlot>
    ),
    /** The worker chip, for the transcript's end. */
    chip,
    /** Workers' open prompts, for the dock above the composer. */
    dock: approvals,
    /** Local: the one-line strips above the message box; they stay under a prompt or a subagent. */
    activityLines: (
      <StructuredActivityLines
        hasWork={hasWork}
        bot={bot}
        isVisible={isVisible}
        renderStrip={renderStrip}
        paneKey={paneKey}
      />
    )
  }
}

/** Local: the strips take upstream's open bot-chat questions (its chip's read), so a bot chat's
 *  questions reach the lines that stand in for the chip. */
function StructuredActivityLines({
  hasWork,
  bot,
  isVisible,
  renderStrip,
  paneKey
}: {
  hasWork: boolean
  bot: Bot | null
  isVisible: boolean
  renderStrip: (botQuestions?: BotChatOpenQuestionsProp) => React.ReactNode
  paneKey: string
}): React.JSX.Element {
  // Subscribed in this leaf so item updates re-render only the lines, never the chat pane root.
  const openQuestions = useBotChatOpenQuestions(isVisible ? bot : null)
  const botQuestions: BotChatOpenQuestionsProp | undefined =
    bot && openQuestions.items.length > 0
      ? {
          bot,
          items: openQuestions.items,
          onAnswered: openQuestions.markAnswered,
          onAnswerFailed: openQuestions.clearAnswered
        }
      : undefined
  return (
    <NativeChatStructuredActivityArea
      hasWork={hasWork || botQuestions !== undefined}
      strip={renderStrip(botQuestions)}
      paneKey={paneKey}
    />
  )
}
