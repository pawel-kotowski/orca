// Local (glass build): Find over a terminal-backed chat's whole transcript, as upstream's
// structured chats have over their journal (#54126). The terminal chat draws only the pages it
// has read; the host reads the CLI's transcript, counts each prose message's matches with the
// same text the transcript draws, and places them by the message's transcript order, the
// cursor the terminal chat pages by.
import { stat } from 'node:fs/promises'
import type { AgentType } from '../../../shared/agent-status/contracts/agent-status-types'
import { findFoldedText } from '../../../shared/locale-lowercase-index'
import type { NativeChatMessage } from '../../../shared/native-chat/native-chat-types'
import {
  NATIVE_CHAT_FIND_SEGMENT_BREAK,
  scanNativeChatFindMatches
} from '../../../shared/native-chat/find/native-chat-find-match-count'
import {
  nativeChatFindSource,
  nativeChatFindText
} from '../../../shared/native-chat/find/native-chat-find-text'
import type {
  NativeChatFindEntry,
  NativeChatFindInput,
  NativeChatFindResult
} from '../../../shared/native-chat/find/native-chat-session-find'
import { resolveNativeChatTranscriptAgent } from '../../../shared/native-chat/native-chat-agent-support'
import { resolveSessionFilePath } from '../session-file-resolver'
import { readNativeChatTranscriptTail } from '../transcript-tail-reader'

/** One prose message the transcript draws: its id, its transcript order and its folded text. */
export type TerminalChatFindRow = { itemId: string; sequence: number; text: string }

/** The rows of a read transcript, in transcript order; messages drawn otherwise are skipped. */
export function terminalChatFindRows(
  messages: readonly NativeChatMessage[]
): TerminalChatFindRow[] {
  const rows: TerminalChatFindRow[] = []
  for (const message of messages) {
    const sequence = message.transcriptOrder
    if (!Number.isSafeInteger(sequence) || sequence! < 0) {
      continue
    }
    const source = nativeChatFindSource(message)
    if (source === null) {
      continue
    }
    rows.push({
      itemId: message.id,
      sequence: sequence!,
      // Smart quotes and final sigma fold as upstream's Find does (#61140).
      text: findFoldedText(nativeChatFindText(source, message.drawnMarkdown !== undefined), true)
    })
  }
  return rows.sort((a, b) => a.sequence - b.sequence)
}

function firstFrom(rows: readonly TerminalChatFindRow[], anchor: number | undefined): number {
  const at = anchor === undefined ? 0 : rows.findIndex((row) => row.sequence >= anchor)
  return at === -1 ? 0 : at
}

/** The answer upstream's structured Find gives, over rows whose text is already read. */
export function findInTerminalChatRows(
  rows: readonly TerminalChatFindRow[],
  input: NativeChatFindInput
): NativeChatFindResult {
  const folded = findFoldedText(input.query, true)
  const countOf = (row: TerminalChatFindRow): number =>
    !folded || folded.includes(NATIVE_CHAT_FIND_SEGMENT_BREAK)
      ? 0
      : scanNativeChatFindMatches(row.text, folded).count
  if (input.firstOnly) {
    // The anchor's rows first, then the top, as the structured host answers it.
    const start = firstFrom(rows, input.anchor)
    const hit = [...rows.slice(start), ...rows.slice(0, start)].find((row) => countOf(row) > 0)
    return {
      totalMatches: 0,
      complete: false,
      match: hit ? { itemId: hit.itemId, sequence: hit.sequence, occurrence: 0, index: -1 } : null,
      before: 0,
      covered: []
    }
  }
  const counts = rows.map(countOf)
  const starts: number[] = []
  let total = 0
  for (const count of counts) {
    starts.push(total)
    total += count
  }
  const { range, index } = input
  const covered: NativeChatFindEntry[] = []
  let before = 0
  rows.forEach((row, at) => {
    if (range && row.sequence < range.from) {
      before += counts[at]
    } else if (range && row.sequence <= range.to) {
      covered.push({
        itemId: row.itemId,
        sequence: row.sequence,
        count: counts[at],
        startIndex: starts[at]
      })
    }
  })
  let hitRow = -1
  if (index !== undefined) {
    hitRow =
      index < total ? starts.findLastIndex((start, at) => start <= index && counts[at] > 0) : -1
  } else if (total > 0) {
    const start = firstFrom(rows, input.anchor)
    const after = counts.findIndex((count, at) => at >= start && count > 0)
    hitRow = after === -1 ? counts.findIndex((count) => count > 0) : after
  }
  const occurrence = hitRow === -1 ? 0 : (index ?? starts[hitRow]) - starts[hitRow]
  return {
    totalMatches: total,
    complete: true,
    match:
      hitRow === -1
        ? null
        : {
            itemId: rows[hitRow].itemId,
            sequence: rows[hitRow].sequence,
            occurrence,
            index: starts[hitRow] + occurrence
          },
    before,
    covered
  }
}

// The last transcript read, kept while the file is unchanged: each typed letter asks again.
const cache = new Map<string, { size: number; mtimeMs: number; rows: TerminalChatFindRow[] }>()
const MAX_CACHED_TRANSCRIPTS = 8

async function readRows(
  args: { agent: AgentType; sessionId: string; transcriptPath?: string },
  signal?: AbortSignal
): Promise<TerminalChatFindRow[]> {
  const filePath = await resolveSessionFilePath(
    args.agent,
    args.sessionId,
    args.transcriptPath ? { transcriptPath: args.transcriptPath } : {},
    signal
  )
  if (!filePath) {
    throw new Error('Transcript unavailable')
  }
  // A path only another host reads (SSH, WSL) has no stat here: it is read each time.
  const version = await stat(filePath).catch(() => null)
  const kept = cache.get(filePath)
  if (version && kept && kept.size === version.size && kept.mtimeMs === version.mtimeMs) {
    return kept.rows
  }
  const read = await readNativeChatTranscriptTail(
    {
      agent: args.agent,
      sessionId: args.sessionId,
      filePath,
      limit: Number.MAX_SAFE_INTEGER,
      sourceOrder: true
    },
    signal
  )
  if (!('messages' in read)) {
    throw new Error(read.error)
  }
  const rows = terminalChatFindRows(read.messages)
  cache.delete(filePath)
  if (version) {
    cache.set(filePath, { size: version.size, mtimeMs: version.mtimeMs, rows })
  }
  if (cache.size > MAX_CACHED_TRANSCRIPTS) {
    cache.delete(cache.keys().next().value!)
  }
  return rows
}

export async function findInTerminalChatTranscript(
  args: { agent: AgentType; sessionId: string; transcriptPath?: string },
  input: NativeChatFindInput,
  signal?: AbortSignal
): Promise<NativeChatFindResult> {
  if (resolveNativeChatTranscriptAgent(args.agent) === 'opencode') {
    // OpenCode keeps no transcript file the chat pages by.
    throw new Error('Find over the whole chat is not available for this agent')
  }
  const rows = await readRows(args, signal)
  signal?.throwIfAborted()
  return findInTerminalChatRows(rows, input)
}
