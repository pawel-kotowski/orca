import type { NativeChatMessage } from '../native-chat-types'
import { normalizedNativeChatUserMessageText } from './images/native-chat-image-transcript-markers'
import { orchestrationMailPointerSource } from './native-chat-orchestration-mail-pointer'
import { isQuietBotResult, quietBotResultText } from '../../bot-quiet-result'

/** One thing the agent did in the latest turn, as the chat shows it. */
export type NativeChatConversationStep = {
  /** The agent's own words: its narration of what it is doing. */
  kind: 'said'
  text: string
}

/** A conversation at a glance: what it was asked first and last, what it did since, its answer. */
export type NativeChatConversationSummary = {
  /** Null when the loaded window starts after the first prompt. */
  firstPrompt: string | null
  lastPrompt: string | null
  /** When the person sent `lastPrompt` (provider clock); null when unknown. */
  lastPromptAt: number | null
  /** The latest turn's narration lines, newest last, at most `stepLimit`. */
  steps: NativeChatConversationStep[]
  /** The agent's last words once the turn is done. */
  finalAnswer: string | null
}

const MAX_STEP_CHARS = 200

function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_STEP_CHARS ? `${flat.slice(0, MAX_STEP_CHARS - 1)}…` : flat
}

// Messages the harness writes as the user (a background task's notification, a reminder, a slash
// command's wrapper), another agent's message and Orca's mail notice are not prompts a person typed.
const HARNESS_USER_MESSAGE =
  /^<(?:task-notification|system-reminder|local-command-[a-z-]+|command-[a-z-]+|bash-[a-z-]+|user-prompt-submit-hook)\b/

function userPrompt(message: NativeChatMessage): string | null {
  if (message.role !== 'user' || message.from) {
    return null
  }
  const text = normalizedNativeChatUserMessageText(message)?.trim()
  return text && !HARNESS_USER_MESSAGE.test(text) && !orchestrationMailPointerSource(text)
    ? text
    : null
}

type TurnEnding = 'quiet' | 'said' | 'silent'

/** How the turn that ends before `end` finished, and where it began. As its host reads a bot's
 *  reply: the last words only the marker, with work after any words before it, is a quiet turn;
 *  words right before the marker are its answer. */
function readTurnEnding(
  messages: readonly NativeChatMessage[],
  end: number
): { ending: TurnEnding; start: number } {
  let start = end - 1
  while (start > 0 && messages[start]!.role !== 'user' && messages[start]!.role !== 'system') {
    start -= 1
  }
  start = Math.max(start, 0)
  let marker = false
  let workAfterMarker = false
  for (let index = end - 1; index >= start; index -= 1) {
    const message = messages[index]!
    if (message.role !== 'assistant') {
      continue
    }
    for (let at = message.blocks.length - 1; at >= 0; at -= 1) {
      const block = message.blocks[at]!
      if (block.type === 'tool-call') {
        workAfterMarker ||= marker
      } else if (block.type === 'text' && block.text.trim()) {
        if (!isQuietBotResult(block.text)) {
          return { ending: marker && workAfterMarker ? 'quiet' : 'said', start }
        }
        marker = true
      }
    }
  }
  return { ending: marker ? 'quiet' : 'silent', start }
}

/** Where the transcript ends once its trailing silent bot turns (a turn whose last words are only
 *  `NO_REPLY`) are left out, with any turn after them that has said nothing yet. */
function endBeforeQuietTurns(messages: readonly NativeChatMessage[]): number {
  let end = messages.length
  let cut = messages.length
  while (end > 0) {
    const { ending, start } = readTurnEnding(messages, end)
    if (ending === 'said') {
      break
    }
    if (ending === 'quiet') {
      cut = start
    }
    end = start
  }
  return cut
}

/**
 * Summarize a decoded transcript for a glance (the activity view): its first and last prompt,
 * the steps of the latest turn as the chat UI names them, and the answer once that turn is done.
 * A silent turn is no news, so the glance stays on the turn before it.
 */
export function summarizeNativeChatConversation(
  allMessages: readonly NativeChatMessage[],
  options: { working: boolean; startsAtFirstMessage: boolean; stepLimit?: number }
): NativeChatConversationSummary {
  const end = endBeforeQuietTurns(allMessages)
  if (end === allMessages.length) {
    return summarizeTurns(allMessages, options)
  }
  // The turns before it are over, whatever runs now.
  const before = summarizeTurns(allMessages.slice(0, end), { ...options, working: false })
  const firstPrompt = summarizeTurns(allMessages, options).firstPrompt
  return { ...before, firstPrompt }
}

function summarizeTurns(
  messages: readonly NativeChatMessage[],
  {
    working,
    startsAtFirstMessage,
    stepLimit = 3
  }: { working: boolean; startsAtFirstMessage: boolean; stepLimit?: number }
): NativeChatConversationSummary {
  let firstPrompt: string | null = null
  let lastPrompt: string | null = null
  let lastPromptIndex = -1
  let lastPromptAt: number | null = null
  for (const [index, message] of messages.entries()) {
    const prompt = userPrompt(message)
    if (prompt === null) {
      continue
    }
    firstPrompt ??= prompt
    lastPrompt = prompt
    lastPromptIndex = index
    lastPromptAt = message.timestamp
  }
  const steps: NativeChatConversationStep[] = []
  for (const message of messages.slice(lastPromptIndex + 1)) {
    if (message.role !== 'assistant') {
      continue
    }
    for (const block of message.blocks) {
      // Why: a glance reads the agent's own narration; its commands stay in the chat. A bot's quiet
      // marker is no words.
      const text = block.type === 'text' ? quietBotResultText(block.text) : ''
      if (text.trim()) {
        steps.push({ kind: 'said', text: oneLine(text) })
      }
    }
  }
  let finalAnswer: string | null = null
  if (!working && steps.at(-1)?.kind === 'said') {
    // Keep the answer whole; the card clamps it, the steps list does not repeat it.
    const lastText = messages
      .slice(lastPromptIndex + 1)
      .flatMap((message) =>
        message.role === 'assistant'
          ? message.blocks.flatMap((block) =>
              block.type === 'text' ? [quietBotResultText(block.text)] : []
            )
          : []
      )
      .findLast((text) => text.trim())
    finalAnswer = lastText?.trim() ?? null
    steps.pop()
  }
  return {
    firstPrompt: startsAtFirstMessage ? firstPrompt : null,
    lastPrompt,
    lastPromptAt,
    steps: steps.slice(-stepLimit),
    finalAnswer
  }
}
