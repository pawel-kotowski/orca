import {
  NATIVE_CHAT_INTERRUPTED_STATUS_TEXT,
  type NativeChatBlock,
  type NativeChatMessage,
  type NativeChatTurnLifecycle
} from '../../../shared/native-chat/native-chat-types'
import type { AgentSessionTokenUsage } from '../../../shared/agent-session/conversation-context/agent-session-context-usage'
import { extractAntigravityUserRequest } from '../../../shared/agent-hook-listener/transcript-lines'
import { extractString } from '../../../shared/text/trimmed-string'
import { parseJsonObject } from '../../ai-vault/parsing/session-json-object'
import { asRecord } from '../../ai-vault/parsing/session-record-fields'
import { timestampMs } from '../../ai-vault/parsing/session-record-time'
import { toolResultOutput } from './transcript-record-blocks'

const ANTIGRAVITY_STEP_HEADER_LINE = /^(?:Created At|Completed At): [^\r\n]*(?:\r?\n|$)/

/** Decode one `agy` `transcript.jsonl` line into a terminal-backed chat message. */
export function decodeAntigravityChatTranscriptLine(
  line: string,
  fallbackId: string
): NativeChatMessage | null {
  const record = parseJsonObject(line)
  if (!record) {
    return null
  }
  const source = extractString(record.source)
  const type = extractString(record.type)
  const status = extractString(record.status)
  const id = antigravityRecordId(record, fallbackId)
  const timestamp = parseTimestamp(record.created_at)

  if (isAntigravityUserInput(source, type)) {
    const content = typeof record.content === 'string' ? record.content : ''
    const text = extractAntigravityUserRequest(content)
    return text
      ? {
          id,
          role: 'user',
          blocks: [{ type: 'text', text }],
          timestamp,
          source: 'transcript'
        }
      : null
  }

  if (source === 'MODEL' && type === 'PLANNER_RESPONSE') {
    const content = typeof record.content === 'string' ? record.content : ''
    const thinking = typeof record.thinking === 'string' ? record.thinking.trim() : ''
    const toolCalls = antigravityToolCallBlocks(record.tool_calls)
    const serving = antigravityServing(record, status)
    const blocks: NativeChatBlock[] = []
    if (content.trim()) {
      blocks.push({ type: 'text', text: content })
    }
    blocks.push(...toolCalls)
    if (blocks.length > 0) {
      return {
        id,
        role: 'assistant',
        blocks,
        timestamp,
        source: 'transcript',
        ...serving
      }
    }
    if (thinking) {
      return {
        id: `${id}:reasoning`,
        role: 'reasoning',
        blocks: [{ type: 'text', text: thinking }],
        timestamp,
        source: 'transcript',
        ...serving
      }
    }
    if (isCanceledStatus(status)) {
      return {
        id,
        role: 'system',
        blocks: [{ type: 'text', text: NATIVE_CHAT_INTERRUPTED_STATUS_TEXT }],
        timestamp,
        source: 'transcript'
      }
    }
    if (status === 'ERROR') {
      const error = extractString(record.error)
      return error
        ? {
            id,
            role: 'system',
            blocks: [{ type: 'text', text: error }],
            timestamp,
            source: 'transcript'
          }
        : null
    }
    return null
  }

  if (source === 'MODEL' && type === 'GENERIC') {
    const rawOutput = toolResultOutput(record.content)
    const stripped = stripAntigravityStepHeaders(rawOutput)
    const errorText = extractString(record.error)
    const isError = status === 'ERROR' || Boolean(errorText)
    const output = stripped || errorText || ''
    if (!output && !isError) {
      return null
    }
    const callId = extractString(record.call_id) ?? extractString(record.tool_call_id)
    return {
      id,
      role: 'tool',
      blocks: [
        {
          type: 'tool-result',
          output,
          ...(callId ? { callId } : {}),
          ...(isError ? { isError: true } : {})
        }
      ],
      timestamp,
      source: 'transcript'
    }
  }

  return null
}

/** Recover turn lifecycle boundaries from `agy` `transcript.jsonl` records. */
export function decodeAntigravityTurnLifecycle(
  line: string,
  fallbackId: string
): NativeChatTurnLifecycle | null {
  const record = parseJsonObject(line)
  if (!record) {
    return null
  }
  const source = extractString(record.source)
  const type = extractString(record.type)
  const status = extractString(record.status)
  const turnId = antigravityRecordId(record, fallbackId)
  const timestamp = parseTimestamp(record.created_at)

  if (isAntigravityUserInput(source, type)) {
    const content = typeof record.content === 'string' ? record.content : ''
    return extractAntigravityUserRequest(content) ? { state: 'working', turnId, timestamp } : null
  }

  if (source === 'SYSTEM' && type === 'SYSTEM_MESSAGE') {
    return { state: 'working', turnId, timestamp }
  }

  if (source === 'MODEL' && type === 'PLANNER_RESPONSE') {
    if (isCanceledStatus(status)) {
      return { state: 'interrupted', turnId, timestamp }
    }
    const hasToolCalls = Array.isArray(record.tool_calls) && record.tool_calls.length > 0
    if (hasToolCalls) {
      return null
    }
    if (
      status === 'DONE' &&
      typeof record.content === 'string' &&
      record.content.trim().length > 0
    ) {
      return { state: 'completed', turnId, timestamp }
    }
    if (status === 'ERROR') {
      return { state: 'completed', turnId, timestamp }
    }
  }

  return null
}

function antigravityRecordId(record: Record<string, unknown>, fallbackId: string): string {
  const step = typeof record.step_index === 'number' ? String(record.step_index) : record.step_index
  return typeof step === 'string' && /^\d+$/.test(step) ? `step:${step}` : fallbackId
}

function isAntigravityUserInput(source: string | null, type: string | null): boolean {
  return (
    (source === 'USER_EXPLICIT' || source === 'USER') &&
    (type === 'USER_INPUT' || type === 'REQUEST')
  )
}

function isCanceledStatus(status: string | null): boolean {
  return status === 'CANCELED' || status === 'CANCELLED'
}

function antigravityServing(
  record: Record<string, unknown>,
  status: string | null
): Pick<NativeChatMessage, 'model' | 'usage'> {
  const model = extractString(record.model)
  const usage =
    status === 'ERROR' || isCanceledStatus(status) ? null : antigravityTokenUsage(record)
  return {
    ...(model ? { model } : {}),
    ...(usage ? { usage } : {})
  }
}

function antigravityTokenUsage(record: Record<string, unknown>): AgentSessionTokenUsage | null {
  const inputTokens = tokenCount(record.input_tokens)
  const cacheCreationInputTokens = tokenCount(
    record.cache_creation_tokens ?? record.cache_write_tokens
  )
  const cacheReadInputTokens = tokenCount(record.cache_read_tokens)
  const outputTokens = tokenCount(record.output_tokens)
  if (inputTokens + cacheCreationInputTokens + cacheReadInputTokens + outputTokens === 0) {
    return null
  }
  return {
    inputTokens,
    cacheCreationInputTokens,
    cacheReadInputTokens,
    outputTokens
  }
}

function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function antigravityToolCallBlocks(value: unknown): NativeChatBlock[] {
  if (!Array.isArray(value)) {
    return []
  }
  const blocks: NativeChatBlock[] = []
  for (const item of value) {
    const record = asRecord(item)
    if (!record) {
      continue
    }
    const name = extractString(record.name) ?? extractString(record.tool) ?? 'tool'
    const callId = extractString(record.id) ?? extractString(record.call_id)
    const input = normalizeAntigravityToolInput(record.args ?? record.arguments ?? record.input)
    blocks.push({
      type: 'tool-call',
      name,
      input,
      ...(callId ? { callId } : {})
    })
  }
  return blocks
}

/** `agy` writes each argument value in `args` as a JSON-encoded string (e.g. `"\"/path\""`). */
function normalizeAntigravityToolInput(value: unknown): unknown {
  if (typeof value === 'string') {
    return parseJsonValueOrKeep(value)
  }
  const record = asRecord(value)
  if (!record) {
    return value
  }
  const normalized: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(record)) {
    normalized[key] = typeof entry === 'string' ? parseJsonValueOrKeep(entry) : entry
  }
  return normalized
}

function parseJsonValueOrKeep(raw: string): unknown {
  const trimmed = raw.trim()
  if (!trimmed) {
    return raw
  }
  try {
    return JSON.parse(trimmed)
  } catch {
    return raw
  }
}

function stripAntigravityStepHeaders(text: string): string {
  let rest = text
  while (ANTIGRAVITY_STEP_HEADER_LINE.test(rest)) {
    rest = rest.replace(ANTIGRAVITY_STEP_HEADER_LINE, '')
  }
  return rest.trim() ? rest : text
}

function parseTimestamp(value: unknown): number | null {
  const parsed = timestampMs(value)
  return Number.isFinite(parsed) ? parsed : null
}
