import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { IdleCompactionSessionFacts } from './idle-compaction-session-facts'

type JsonRecord = Record<string, unknown>

const CONVERSATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/
const COMPACT_COMMAND_PATTERN = /^\/compact(?:\s|$)/i
const COMPACTION_TYPE_PATTERN =
  /^(?:COMPACTION|CONTEXT_COMPACTION|CHECKPOINT|COMPACT_BOUNDARY|CONTEXT_COMPRESSED)$/i
const COMPACTION_SYSTEM_TEXT_PATTERN =
  /\b(?:compaction checkpoint|conversation compacted|context compacted)\b/i

function record(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function parseTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function rowTime(row: JsonRecord): number {
  return parseTimestamp(row.created_at) || parseTimestamp(row.timestamp)
}

function resolveHostHomePath(): string {
  try {
    return getAppEnvironment().getPath('home')
  } catch {
    return homedir()
  }
}

async function isRegularFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

/**
 * Resolves an Antigravity conversation's transcript path: uses `transcriptPath` directly when
 * provided and present, otherwise checks `~/.gemini/antigravity-cli/brain/<sessionId>/.system_generated/logs/transcript.jsonl`.
 */
export async function resolveAntigravityTranscriptPath(
  sessionId: string,
  options: {
    transcriptPath?: string | null
    homePath?: string
    accountHomePath?: string | null
  } = {}
): Promise<string | null> {
  const direct = options.transcriptPath?.trim()
  if (direct && (await isRegularFile(direct))) {
    return direct
  }
  const trimmedId = sessionId.trim()
  if (!CONVERSATION_ID_PATTERN.test(trimmedId)) {
    return null
  }
  const hostGeminiDir = join(options.homePath ?? resolveHostHomePath(), '.gemini')
  const geminiRoots = [...new Set([options.accountHomePath?.trim(), hostGeminiDir].filter(Boolean))]
  for (const geminiRoot of geminiRoots) {
    const logsDir = join(
      geminiRoot as string,
      'antigravity-cli',
      'brain',
      trimmedId,
      '.system_generated',
      'logs'
    )
    for (const fileName of ['transcript.jsonl', 'transcript_full.jsonl']) {
      const candidate = join(logsDir, fileName)
      if (await isRegularFile(candidate)) {
        return candidate
      }
    }
  }
  return null
}

function stripUserRequestWrapper(text: string): string {
  return text
    .trim()
    .replace(/^<USER_REQUEST>\s*/i, '')
    .replace(/\s*<\/USER_REQUEST>$/i, '')
    .trim()
}

function isCompactUserInput(row: JsonRecord): boolean {
  if (row.type !== 'USER_INPUT' || typeof row.content !== 'string') {
    return false
  }
  return COMPACT_COMMAND_PATTERN.test(stripUserRequestWrapper(row.content))
}

function isCompactionStep(row: JsonRecord): boolean {
  if (typeof row.type === 'string' && COMPACTION_TYPE_PATTERN.test(row.type)) {
    return true
  }
  if (
    row.type === 'system' &&
    (row.subtype === 'compact_boundary' || row.subtype === 'compaction')
  ) {
    return true
  }
  return (
    row.type === 'SYSTEM_MESSAGE' &&
    typeof row.content === 'string' &&
    COMPACTION_SYSTEM_TEXT_PATTERN.test(row.content)
  )
}

function plannerResponseContextTokens(row: JsonRecord): number | null {
  if (row.type !== 'PLANNER_RESPONSE') {
    return null
  }
  const usage = record(row.usage)
  const inputTokens =
    finiteNumber(row.input_tokens) ??
    finiteNumber(row.inputTokens) ??
    finiteNumber(usage?.input_tokens) ??
    finiteNumber(usage?.inputTokens)
  const cacheReadTokens =
    finiteNumber(row.cache_read_tokens) ??
    finiteNumber(row.cacheReadTokens) ??
    finiteNumber(row.cache_read_input_tokens) ??
    finiteNumber(usage?.cache_read_tokens) ??
    finiteNumber(usage?.cacheReadTokens) ??
    finiteNumber(usage?.cache_read_input_tokens)
  if (inputTokens === null && cacheReadTokens === null) {
    return null
  }
  return (inputTokens ?? 0) + (cacheReadTokens ?? 0)
}

/**
 * Antigravity transcript (`transcript.jsonl`, rows newest-first): reads the newest
 * `PLANNER_RESPONSE` token count (`input_tokens + cache_read_tokens` or `input_tokens`), and
 * detects whether a compaction already happened at or after `since`.
 */
export function antigravitySessionFacts(
  rows: JsonRecord[],
  since: number
): IdleCompactionSessionFacts {
  let contextTokens: number | null = null
  let compactedSince = false
  for (const row of rows) {
    const at = rowTime(row)
    if (isCompactionStep(row)) {
      if (at >= since) {
        compactedSince = true
      }
      if (contextTokens === null) {
        contextTokens = 0
      }
      continue
    }
    if (isCompactUserInput(row)) {
      if (at >= since) {
        compactedSince = true
      }
      continue
    }
    const tokens = plannerResponseContextTokens(row)
    if (tokens !== null && contextTokens === null) {
      contextTokens = tokens
    }
    if (contextTokens !== null && !compactedSince && at > 0 && at < since) {
      break
    }
  }
  return { contextTokens, compactedSince }
}
