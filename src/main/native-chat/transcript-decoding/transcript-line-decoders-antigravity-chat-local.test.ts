import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { NATIVE_CHAT_INTERRUPTED_STATUS_TEXT } from '../../../shared/native-chat/native-chat-types'
import { resolveSessionFilePath } from '../session-file-resolver'
import { readNativeChatTranscript } from '../transcript-reader'
import { readNativeChatTranscriptTail } from '../transcript-tail-reader'
import {
  decodeAntigravityChatTranscriptLine,
  decodeAntigravityTurnLifecycle
} from './transcript-line-decoders-antigravity-chat-local'
import { nativeChatTurnEvidenceObserverForAgent } from './transcript-turn-evidence'
import { nativeChatTurnLifecycleDecoderForAgent } from './transcript-turn-lifecycle'

const tempDirs: string[] = []

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await rm(dir, { recursive: true, force: true })
  }
})

describe('decodeAntigravityChatTranscriptLine', () => {
  it('decodes USER_INPUT stripping <USER_REQUEST> tags', () => {
    const line = JSON.stringify({
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      status: 'DONE',
      created_at: '2026-11-30T16:49:50Z',
      content: '<USER_REQUEST>\nFix the transcript reader\n</USER_REQUEST>'
    })
    expect(decodeAntigravityChatTranscriptLine(line, 'fallback:0')).toEqual({
      id: 'step:0',
      role: 'user',
      blocks: [{ type: 'text', text: 'Fix the transcript reader' }],
      timestamp: Date.parse('2026-11-30T16:49:50Z'),
      source: 'transcript'
    })
  })

  it('decodes PLANNER_RESPONSE with tool_calls, unwrapping JSON-encoded args and keeping usage/model', () => {
    const line = JSON.stringify({
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-30T17:15:26Z',
      model: 'gemini-4-neon-high',
      input_tokens: 3569,
      cache_read_tokens: 9737,
      output_tokens: 873,
      thinking: 'Internal chain of thought should not appear as assistant prose.',
      tool_calls: [
        {
          name: 'read_file',
          args: {
            Path: '"/Users/pawel/file.ts"',
            StartLine: '10'
          }
        }
      ]
    })
    expect(decodeAntigravityChatTranscriptLine(line, 'fallback:1')).toEqual({
      id: 'step:1',
      role: 'assistant',
      blocks: [
        {
          type: 'tool-call',
          name: 'read_file',
          input: { Path: '/Users/pawel/file.ts', StartLine: 10 }
        }
      ],
      timestamp: Date.parse('2026-11-30T17:15:26Z'),
      source: 'transcript',
      model: 'gemini-4-neon-high',
      usage: {
        inputTokens: 3569,
        cacheCreationInputTokens: 0,
        cacheReadInputTokens: 9737,
        outputTokens: 873
      }
    })
  })

  it('decodes PLANNER_RESPONSE final prose without leaking thinking into text blocks', () => {
    const line = JSON.stringify({
      step_index: 3,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-30T17:16:00Z',
      model: 'gemini-4-neon-high',
      input_tokens: 8075,
      cache_read_tokens: 66092,
      output_tokens: 236,
      thinking: 'Private reasoning',
      content: 'All checks pass.'
    })
    expect(decodeAntigravityChatTranscriptLine(line, 'fallback:3')).toEqual({
      id: 'step:3',
      role: 'assistant',
      blocks: [{ type: 'text', text: 'All checks pass.' }],
      timestamp: Date.parse('2026-11-30T17:16:00Z'),
      source: 'transcript',
      model: 'gemini-4-neon-high',
      usage: {
        inputTokens: 8075,
        cacheCreationInputTokens: 0,
        cacheReadInputTokens: 66092,
        outputTokens: 236
      }
    })
  })

  it('decodes thinking-only PLANNER_RESPONSE as reasoning and canceled response as interrupted', () => {
    const thinkingLine = JSON.stringify({
      step_index: 4,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-30T17:16:10Z',
      thinking: 'Checking edge cases'
    })
    expect(decodeAntigravityChatTranscriptLine(thinkingLine, 'fallback:4')).toMatchObject({
      id: 'step:4:reasoning',
      role: 'reasoning',
      blocks: [{ type: 'text', text: 'Checking edge cases' }]
    })

    const canceledLine = JSON.stringify({
      step_index: 5,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'CANCELED',
      created_at: '2026-11-30T17:16:20Z'
    })
    expect(decodeAntigravityChatTranscriptLine(canceledLine, 'fallback:5')).toMatchObject({
      id: 'step:5',
      role: 'system',
      blocks: [{ type: 'text', text: NATIVE_CHAT_INTERRUPTED_STATUS_TEXT }]
    })
  })

  it('decodes GENERIC tool outputs and errors, stripping step timestamp headers', () => {
    const okLine = JSON.stringify({
      step_index: 2,
      source: 'MODEL',
      type: 'GENERIC',
      status: 'DONE',
      created_at: '2026-11-30T17:15:33Z',
      content:
        'Created At: 2026-11-30T18:15:33+01:00\nCompleted At: 2026-11-30T18:15:35+01:00\nShowing lines 1-5 of 5\n1: hello'
    })
    expect(decodeAntigravityChatTranscriptLine(okLine, 'fallback:2')).toEqual({
      id: 'step:2',
      role: 'tool',
      blocks: [{ type: 'tool-result', output: 'Showing lines 1-5 of 5\n1: hello' }],
      timestamp: Date.parse('2026-11-30T17:15:33Z'),
      source: 'transcript'
    })

    const errLine = JSON.stringify({
      step_index: 6,
      source: 'MODEL',
      type: 'GENERIC',
      status: 'ERROR',
      error: 'file does not exist',
      created_at: '2026-11-30T17:15:41Z',
      content:
        'Created At: 2026-11-30T18:15:41+01:00\nCompleted At: 2026-11-30T18:15:42+01:00\nEncountered error: file does not exist'
    })
    expect(decodeAntigravityChatTranscriptLine(errLine, 'fallback:6')).toEqual({
      id: 'step:6',
      role: 'tool',
      blocks: [
        {
          type: 'tool-result',
          output: 'Encountered error: file does not exist',
          isError: true
        }
      ],
      timestamp: Date.parse('2026-11-30T17:15:41Z'),
      source: 'transcript'
    })
  })

  it('hides internal SYSTEM_MESSAGE rows from chat messages', () => {
    const line = JSON.stringify({
      step_index: 7,
      source: 'SYSTEM',
      type: 'SYSTEM_MESSAGE',
      status: 'DONE',
      created_at: '2026-11-30T17:15:45Z',
      content: '<SYSTEM_MESSAGE>subagent done</SYSTEM_MESSAGE>'
    })
    expect(decodeAntigravityChatTranscriptLine(line, 'fallback:7')).toBeNull()
  })
})

describe('Antigravity turn lifecycle and evidence', () => {
  it('decodes working, tool-continuing, completed, and interrupted lifecycle markers', () => {
    expect(nativeChatTurnLifecycleDecoderForAgent('antigravity')).toBe(
      decodeAntigravityTurnLifecycle
    )
    const userLine = JSON.stringify({
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      status: 'DONE',
      created_at: '2026-11-30T17:00:00Z',
      content: '<USER_REQUEST>Run tests</USER_REQUEST>'
    })
    const toolPlanLine = JSON.stringify({
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-30T17:00:01Z',
      tool_calls: [{ name: 'run_command', args: { CommandLine: '"pnpm test"' } }]
    })
    const finalPlanLine = JSON.stringify({
      step_index: 3,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-30T17:00:05Z',
      content: 'Tests passed.'
    })
    const canceledLine = JSON.stringify({
      step_index: 4,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'CANCELED',
      created_at: '2026-11-30T17:00:06Z'
    })
    expect(decodeAntigravityTurnLifecycle(userLine, 'f:0')?.state).toBe('working')
    expect(decodeAntigravityTurnLifecycle(toolPlanLine, 'f:1')).toBeNull()
    expect(decodeAntigravityTurnLifecycle(finalPlanLine, 'f:3')?.state).toBe('completed')
    expect(decodeAntigravityTurnLifecycle(canceledLine, 'f:4')?.state).toBe('interrupted')
  })

  it('proves completion from newest final PLANNER_RESPONSE and invalidates when activity follows', () => {
    const finalLine = JSON.stringify({
      step_index: 2,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-30T17:00:05Z',
      content: 'Done.'
    })
    const genericLine = JSON.stringify({
      step_index: 3,
      source: 'MODEL',
      type: 'GENERIC',
      status: 'DONE',
      created_at: '2026-11-30T17:00:06Z',
      content: 'tool output'
    })
    const okObserver = nativeChatTurnEvidenceObserverForAgent('antigravity')!
    const finalMsg = decodeAntigravityChatTranscriptLine(finalLine, 'f:2')
    okObserver.observe(finalLine, 'f:2', 200, finalMsg)
    expect(okObserver.result([0, 100, 200])).toEqual({ state: 'completed', replyIndex: 2 })

    const trailingObserver = nativeChatTurnEvidenceObserverForAgent('antigravity')!
    trailingObserver.observe(
      genericLine,
      'f:3',
      300,
      decodeAntigravityChatTranscriptLine(genericLine, 'f:3')
    )
    trailingObserver.observe(finalLine, 'f:2', 200, finalMsg)
    expect(trailingObserver.result([0, 200, 300])).toBeUndefined()
  })
})

describe('Antigravity transcript discovery and end-to-end reading', () => {
  it('resolves brain/<sessionId>/.system_generated/logs/transcript.jsonl and reads full & tail', async () => {
    const brainDir = await mkdtemp(join(tmpdir(), 'orca-agy-brain-'))
    tempDirs.push(brainDir)
    const sessionId = '570de4b2-f3fd-4988-b93b-ce3b4befb8ab'
    const logsDir = join(brainDir, sessionId, '.system_generated', 'logs')
    await mkdir(logsDir, { recursive: true })
    const transcriptPath = join(logsDir, 'transcript.jsonl')
    const lines = [
      JSON.stringify({
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        status: 'DONE',
        created_at: '2026-11-30T17:00:00Z',
        content: '<USER_REQUEST>Inspect package.json</USER_REQUEST>'
      }),
      JSON.stringify({
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: '2026-11-30T17:00:02Z',
        model: 'gemini-4-neon-high',
        input_tokens: 12000,
        cache_read_tokens: 38000,
        output_tokens: 90,
        thinking: 'Reading package.json',
        tool_calls: [{ name: 'read_file', args: { Path: '"/repo/package.json"' } }]
      }),
      JSON.stringify({
        step_index: 2,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        created_at: '2026-11-30T17:00:03Z',
        content: 'Created At: 2026-11-30T18:00:03+01:00\n{"name":"orca"}'
      }),
      JSON.stringify({
        step_index: 3,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: '2026-11-30T17:00:05Z',
        model: 'gemini-4-neon-high',
        input_tokens: 15000,
        cache_read_tokens: 45000,
        output_tokens: 40,
        content: 'The package name is `orca`.'
      })
    ]
    await writeFile(transcriptPath, `${lines.join('\n')}\n`, 'utf8')

    expect(
      await resolveSessionFilePath('antigravity', sessionId, { antigravityBrainDir: brainDir })
    ).toBe(transcriptPath)
    expect(
      await resolveSessionFilePath('antigravity', '../escape', { antigravityBrainDir: brainDir })
    ).toBeNull()

    const full = await readNativeChatTranscript('antigravity', sessionId, {
      antigravityBrainDir: brainDir
    })
    expect('error' in full).toBe(false)
    if (!('error' in full)) {
      expect(full.messages.map((m) => [m.id, m.role])).toEqual([
        ['step:0', 'user'],
        ['step:1', 'assistant'],
        ['step:2', 'tool'],
        ['step:3', 'assistant']
      ])
      expect(full.messages[3]?.usage).toEqual({
        inputTokens: 15000,
        cacheCreationInputTokens: 0,
        cacheReadInputTokens: 45000,
        outputTokens: 40
      })
    }

    const tail = await readNativeChatTranscriptTail({
      agent: 'antigravity',
      sessionId,
      antigravityBrainDir: brainDir,
      limit: 10
    })
    expect('error' in tail).toBe(false)
    if (!('error' in tail)) {
      expect(tail.messages).toHaveLength(4)
      expect(tail.lifecycle?.state).toBe('completed')
      expect(tail.lifecycle?.turnId).toBe('step:3')
    }
  })
})
