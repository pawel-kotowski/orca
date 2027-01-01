import { readNativeChatComposerDraft } from '@/store/native-chat/drafts/native-chat-composer-draft-store'
import { recoverUnsentSlashDraft } from './recover-unsent-slash-draft'
import { formatAgentTypeLabel } from '../../../../../../shared/agent-status/presentation/agent-type-label'
import { serializeNativeChatAgentReferences } from '../pickers/native-chat-agent-reference-send'
import {
  nativeChatReplyCustody,
  readNativeChatReplyTarget,
  restoreNativeChatReplyTarget,
  settleNativeChatReplySend
} from '@/store/native-chat/replies/native-chat-reply-target'
import {
  nativeChatSendCarriesReply,
  withNativeChatReplyContext
} from '@/store/native-chat/replies/native-chat-reply-quote'
import {
  admitNativeChatPastedText,
  resolveNativeChatPastedText
} from '../../paste/native-chat-composer-pasted-text-references'
import { useCallback, type Dispatch, type SetStateAction } from 'react'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { ReadTerminalDraft } from '@/components/terminal-pane/chat/terminal-composer-draft-read'
import type { NativeChatLaunchDraft } from '@/lib/agent-session/launch/prompt/native-chat-launch-prompt'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '../../../../store/index'
import { emitNativeChatMessageSent } from '@/lib/agent-session/telemetry/native-chat-telemetry'
import {
  backendChatDelivery,
  sendNativeChatMessage,
  sendNativeChatTypedCommand,
  submitNativeChatPrompt,
  type NativeChatSendHandle
} from '../../session/terminal/send/native-chat-runtime-send'
import { sendNativeChatMessageWithImageAttachments } from '../../session/terminal/send/native-chat-runtime-image-send'
import { watchRuntimePtyAnswers } from '@/runtime/hosted-terminals/input/runtime-terminal-answer-watch'
import { resolveNativeChatLaunchDraftSend } from '../../drafts/native-chat-launch-draft-send'
import {
  nativeChatComposerTargetIsRemote,
  type NativeChatResolvedTarget
} from './native-chat-composer-target'
import { isSlashCommandDraft } from '../../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import type { NativeChatTerminalHold } from '../../queue/use-native-chat-terminal-queued-messages'
import { CLAUDE_SEND_NOW_SUBMIT } from '#shared/native-chat/input/composer/native-chat-paste-bytes'
import type { NativeChatPickerState } from '../pickers/use-native-chat-picker-state'
import type { NativeChatSendClassification } from '../../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import type { NativeChatSendLifecycle } from '../../session/terminal/send/use-native-chat-send-lifecycle'
import type { NativeChatPtySessionOptionsSurface } from '../../../../../../shared/native-chat/input/session-options/native-chat-pty-session-options'
import type { NativeChatOptimisticSendOutcome } from '../../session/terminal/delivery/native-chat-optimistic-send-outcome'
import { noteYourChatMessage } from '../../../activity/activity-your-messages'
import {
  answerNativeChatCommandInComposer,
  type NativeChatLocalCommandAnswer
} from '../../session/options/terminal/use-native-chat-local-command-answer'

/** How one terminal send goes: `sendNow` reaches a working Claude at once instead of queueing.
 *  `held` (local) types a message Orca held while the agent worked, leaving the draft alone. */
export type NativeChatPtySendDelivery = {
  sendNow?: boolean
  held?: { text: string; imagePaths: string[] }
  /** Local: Cmd/Ctrl+Enter's "the other thing than the follow-up setting" (see terminalFollowUpDelivery). */
  alternate?: boolean
}

/**
 * Claude's send-now key on an empty box, as in its terminal: the messages Claude holds for the
 * end of the turn go to the model now.
 */
function sendClaudeHeldMessagesNow(args: {
  disabled: boolean
  isDispatchingSessionOption: boolean
  resolveTarget: () => NativeChatResolvedTarget | null
}): boolean {
  const target = args.disabled || args.isDispatchingSessionOption ? null : args.resolveTarget()
  if (!target) {
    return false
  }
  submitNativeChatPrompt(target.ptyId, CLAUDE_SEND_NOW_SUBMIT)
  return true
}

function clearSentComposer(args: {
  terminalTabId: string
  setDraft: (value: string) => void
  setCaret: Dispatch<SetStateAction<number>>
  clearSkillOrigin: () => void
  clearImageAttachments: () => void
  setNotice: (notice: string | null) => void
}): void {
  args.setDraft('')
  args.setCaret(0)
  args.clearSkillOrigin()
  args.clearImageAttachments()
  args.setNotice(null)
  useAppStore.getState().clearNativeChatLaunchDraft(args.terminalTabId)
}

/** How a terminal chat delivers a send: slash-like text alone is typed as a command; anything with images is a message. */
function nativeChatPtySendRoute(
  classification: NativeChatSendClassification,
  imageCount: number
): 'command' | 'message' {
  return classification !== 'chat' && imageCount === 0 ? 'command' : 'message'
}

/** Claude's sends already report their own answers, and a local write has none. */
function watchUnobservedAnswers(agent: AgentType, ptyId: string): (() => Promise<boolean>) | null {
  return agent !== 'claude' && nativeChatComposerTargetIsRemote(ptyId)
    ? watchRuntimePtyAnswers(ptyId)
    : null
}

function reportUnansweredSend(
  handle: NativeChatSendHandle,
  allAccepted: () => Promise<boolean>,
  pendingId: string | undefined,
  report: NativeChatOptimisticSendOutcome | undefined
): void {
  void handle.outcome?.then(async (outcome) => {
    const accepted = await allAccepted()
    if (pendingId && (outcome !== 'submitted' || !accepted)) {
      report?.holdUnanswered(pendingId)
    }
  })
}

export function useNativeChatPtyComposerSend(args: {
  agent: AgentType
  draft: string
  draftScopeKey: string
  imageAttachments: readonly { path: string }[]
  disabled: boolean
  isDispatchingSessionOption: boolean
  launchDraft?: NativeChatLaunchDraft | null
  launchDraftResolved: boolean
  readTerminalDraft?: ReadTerminalDraft
  resolveTarget: () => NativeChatResolvedTarget | null
  classifySend: NativeChatPickerState['classifySend']
  onOptimisticSend?: (text: string, imagePaths?: string[], recovery?: boolean) => string | undefined
  optimisticSendOutcome?: NativeChatOptimisticSendOutcome
  onSlashCommand?: (command: string, output?: string) => void
  onCommandSent: (command: string, delivery: NativeChatSendHandle) => void
  answerCommandLocally?: NativeChatLocalCommandAnswer
  onSubmitted?: () => void
  sessionOptionsSurface: NativeChatPtySessionOptionsSurface | null
  terminalTabId: string
  trackPendingSend: NativeChatSendLifecycle['trackPendingSend']
  setDraft: (value: string) => void
  setCaret: Dispatch<SetStateAction<number>>
  clearSkillOrigin: () => void
  clearImageAttachments: () => void
  setNotice: (notice: string | null) => void
  /** Local: while the agent works Orca holds a message instead of typing it; true when held. */
  holdWhileWorking?: NativeChatTerminalHold
}): (
  retry?: { text: string; imagePaths?: string[] },
  delivery?: NativeChatPtySendDelivery
) => boolean {
  return useCallback(
    (retry, delivery) => {
      const held = retry ? undefined : delivery?.held
      let text = retry?.text ?? held?.text ?? args.draft
      const imagePaths =
        retry?.imagePaths ??
        held?.imagePaths ??
        (retry ? [] : args.imageAttachments.map((attachment) => attachment.path))
      // Only Claude Code has a send-now key; other agents' messages go as plain Enter sends them.
      const sendNow = delivery?.sendNow === true && args.agent === 'claude'
      if (text.trim() === '' && imagePaths.length === 0 && sendNow && !retry && !held) {
        return sendClaudeHeldMessagesNow(args)
      }
      if ((text.trim() === '' && imagePaths.length === 0) || args.disabled) {
        return false
      }
      // Why: keep option-command and prompt writes from interleaving on the PTY input line.
      if (args.isDispatchingSessionOption) {
        return false
      }
      const target = args.resolveTarget()
      if (!target) {
        return false
      }
      const classification = retry || held ? 'chat' : args.classifySend(text)
      if (classification === 'command' && answerNativeChatCommandInComposer(args)) {
        return false
      }
      // A held message was admitted and written out when it was held.
      if (!held && !admitNativeChatPastedText(args.draftScopeKey, text, args.setNotice)) {
        return false
      }
      const submitted = readNativeChatComposerDraft(args.draftScopeKey)
      text = held
        ? text
        : retry
          ? resolveNativeChatPastedText(args.draftScopeKey, text)
          : serializeNativeChatAgentReferences(text, submitted.document, submitted.pastedTextFiles)
      // Quoted once into the sent text; a retry resends that text and never reads the current reply.
      const route = nativeChatPtySendRoute(classification, imagePaths.length)
      // Only a message carries the reply; a real command keeps it for the next message. A held
      // message (local) took its reply when it was held.
      const reply =
        !retry && !held && nativeChatSendCarriesReply(classification, imagePaths.length)
          ? readNativeChatReplyTarget(args.draftScopeKey)
          : null
      if (reply) {
        text = withNativeChatReplyContext(text, reply, formatAgentTypeLabel(args.agent))
      }
      if (
        !retry &&
        !held &&
        // Why the delivery, not `sendNow`: a Codex send told to go now types with Enter (it has
        // no send-now key) instead of being held.
        delivery?.sendNow !== true &&
        classification === 'chat' &&
        args.holdWhileWorking?.({ text, images: args.imageAttachments })
      ) {
        // Local: the held text carries the quote, so the reply leaves the box with it.
        settleNativeChatReplySend(args.draftScopeKey, reply?.id)
        clearSentComposer(args)
        return true
      }
      const { sendOptions: launchSendOptions } = resolveNativeChatLaunchDraftSend({
        launchDraft: args.launchDraft,
        launchDraftResolved: args.launchDraftResolved,
        agent: args.agent,
        readInputLine: (options) => args.readTerminalDraft?.(options)
      })
      if (launchSendOptions.clearInput === null) {
        args.setNotice(translate('components.native-chat.messageNotSent', 'Message not sent'))
        return false
      }
      let pendingId: string | undefined
      let pendingHandle: NativeChatSendHandle | null = null
      let writeRefused = false
      const backendDelivery = backendChatDelivery(target.ptyId, () =>
        Boolean(pendingId && args.optimisticSendOutcome)
      )
      // Observed writes report a refusal; a slash send has no pending row, so its outcome must.
      const sendOptions =
        args.agent === 'claude' || classification !== 'chat' || backendDelivery
          ? {
              ...launchSendOptions,
              ...backendDelivery,
              ...(sendNow && classification === 'chat'
                ? { submitKey: CLAUDE_SEND_NOW_SUBMIT }
                : {}),
              onWriteRejected: () => {
                writeRefused = true
                // A retry can still be uncertain if only Enter failed. Let its outcome settle it once.
                if (pendingId && !(retry && pendingHandle?.outcome)) {
                  args.optimisticSendOutcome?.reject(pendingId)
                }
              },
              onWriteUnconfirmed: () => {
                if (pendingId) {
                  args.optimisticSendOutcome?.holdUnconfirmed(pendingId, Boolean(backendDelivery))
                }
              }
            }
          : launchSendOptions
      const allAccepted =
        !retry && classification === 'chat' && (imagePaths.length > 0 || text.trim().length > 0)
          ? watchUnobservedAnswers(args.agent, target.ptyId)
          : null
      // Why: slash-like text must not silently drop its attached images.
      if (route === 'command') {
        pendingHandle =
          args.agent === 'codex' && isSlashCommandDraft(text)
            ? sendNativeChatTypedCommand(target.ptyId, text, sendOptions)
            : sendNativeChatMessage(target.ptyId, text, sendOptions)
      } else if (imagePaths.length > 0) {
        pendingHandle = sendNativeChatMessageWithImageAttachments(
          args.agent,
          target.ptyId,
          text,
          imagePaths,
          sendOptions
        )
      } else if (text.trim().length > 0) {
        pendingHandle = sendNativeChatMessage(target.ptyId, text, sendOptions)
      } else {
        submitNativeChatPrompt(target.ptyId)
      }
      if (classification !== 'chat') {
        if (pendingHandle) {
          args.trackPendingSend(pendingHandle)
        }
        if (classification === 'command' && pendingHandle) {
          args.onCommandSent(text.trim(), pendingHandle)
        }
      } else {
        pendingId = args.onOptimisticSend?.(text, imagePaths, retry !== undefined)
        noteYourChatMessage(target.ptyId)
        if (pendingHandle) {
          args.trackPendingSend(pendingHandle, pendingId)
          if (allAccepted) {
            reportUnansweredSend(pendingHandle, allAccepted, pendingId, args.optimisticSendOutcome)
          } else if (retry && pendingId) {
            const id = pendingId
            void pendingHandle.outcome?.then((outcome) => {
              if (outcome === 'not-submitted') {
                args.optimisticSendOutcome?.reject(id)
              } else if (outcome === 'uncertain') {
                args.optimisticSendOutcome?.holdUnconfirmed(id, Boolean(backendDelivery))
              }
            })
          }
        }
      }
      emitNativeChatMessageSent({
        agent: args.agent,
        runtime: nativeChatComposerTargetIsRemote(target.ptyId) ? 'remote' : 'local'
      })
      args.onSubmitted?.()
      if (!retry && !held) {
        // A shown message returns as "not sent → Edit" with its quote; without one, an unsent
        // message puts the reply back, and an unsent slash send its whole draft too.
        const unshownReply =
          settleNativeChatReplySend(args.draftScopeKey, reply?.id) && !pendingId ? reply : null
        const takenAt = nativeChatReplyCustody(args.draftScopeKey)
        const restoreReply = (): void => {
          if (unshownReply) {
            restoreNativeChatReplyTarget(args.draftScopeKey, unshownReply, takenAt)
          }
        }
        if (classification !== 'chat' && pendingHandle) {
          recoverUnsentSlashDraft(
            args.draftScopeKey,
            pendingHandle,
            () => writeRefused,
            restoreReply
          )
        } else {
          void pendingHandle?.outcome?.then((outcome) => {
            if (outcome === 'not-submitted') {
              restoreReply()
            }
          })
        }
        clearSentComposer(args)
      }
      return true
    },
    [args]
  )
}
