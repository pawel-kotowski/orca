import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import { structuredAgentSessionTabId } from '../../../shared/agent-session/view/structured-agent-session-projection'
import type { EnrichedAgentHookEventPayload } from '../server/rows/status-row-types'
import {
  antigravityIdleCompactionLimitSpent,
  idleCompactionLimitSpent,
  isAntigravityRateLimitExhausted
} from './idle-compaction-account-limit'
import {
  antigravitySessionFacts,
  resolveAntigravityTranscriptPath
} from './idle-compaction-antigravity-facts-local'
import { IDLE_COMPACTION_DELAY_MS, IdleCompactionScheduler } from './idle-compaction-scheduler'
import {
  isIdleCompactionAgent,
  readIdleCompactionSessionFacts
} from './idle-compaction-session-facts'

const T0 = Date.parse('2026-11-30T17:00:00Z')
const iso = (ms: number) => new Date(ms).toISOString()

let tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })))
  tempDirs = []
})

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe('antigravitySessionFacts and transcript resolution', () => {
  it('recognizes antigravity as an idle-compaction agent', () => {
    expect(isIdleCompactionAgent('antigravity')).toBe(true)
  })

  it('sums input_tokens and cache_read_tokens from the newest PLANNER_RESPONSE row', () => {
    const rows = [
      { type: 'GENERIC', created_at: iso(T0 + 1000), content: 'tool output' },
      {
        type: 'PLANNER_RESPONSE',
        created_at: iso(T0),
        input_tokens: 12_000,
        cache_read_tokens: 210_000
      },
      {
        type: 'PLANNER_RESPONSE',
        created_at: iso(T0 - 5000),
        input_tokens: 5_000,
        cache_read_tokens: 50_000
      }
    ]
    expect(antigravitySessionFacts(rows, T0 - 1000)).toEqual({
      contextTokens: 222_000,
      compactedSince: false
    })
  })

  it('reads input_tokens alone when cache_read_tokens is absent', () => {
    const rows = [
      { type: 'PLANNER_RESPONSE', created_at: iso(T0), output_tokens: 40 },
      { type: 'PLANNER_RESPONSE', created_at: iso(T0 - 500), input_tokens: 205_000 }
    ]
    expect(antigravitySessionFacts(rows, T0 - 1000)).toEqual({
      contextTokens: 205_000,
      compactedSince: false
    })
  })

  it('detects /compact USER_INPUT and compaction checkpoint rows after turnEndedAt', () => {
    const planner = {
      type: 'PLANNER_RESPONSE',
      created_at: iso(T0),
      input_tokens: 10_000,
      cache_read_tokens: 250_000
    }
    const compactInput = {
      type: 'USER_INPUT',
      created_at: iso(T0 + 60_000),
      content: '<USER_REQUEST>\n/compact focus on files\n</USER_REQUEST>'
    }
    expect(antigravitySessionFacts([compactInput, planner], T0)).toEqual({
      contextTokens: 260_000,
      compactedSince: true
    })

    const checkpoint = {
      type: 'COMPACTION',
      created_at: iso(T0 + 60_000)
    }
    expect(antigravitySessionFacts([checkpoint, planner], T0)).toEqual({
      contextTokens: 0,
      compactedSince: true
    })

    // A compaction before turnEndedAt does not count as compacted since the turn.
    const olderCompact = {
      type: 'USER_INPUT',
      created_at: iso(T0 - 60_000),
      content: '/compact'
    }
    expect(antigravitySessionFacts([planner, olderCompact], T0)).toEqual({
      contextTokens: 260_000,
      compactedSince: false
    })
  })

  it('resolves ~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl and direct transcriptPath', async () => {
    const home = await makeTempDir('agy-idle-home-')
    const id = '3553232b-49d5-4efd-aeed-f7172fff4645'
    const logsDir = join(
      home,
      '.gemini',
      'antigravity-cli',
      'brain',
      id,
      '.system_generated',
      'logs'
    )
    await mkdir(logsDir, { recursive: true })
    const transcript = join(logsDir, 'transcript.jsonl')
    await writeFile(
      transcript,
      `${JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: iso(T0),
        input_tokens: 4_000,
        cache_read_tokens: 220_000
      })}\n`
    )

    expect(await resolveAntigravityTranscriptPath(id, { homePath: home })).toBe(transcript)
    expect(await resolveAntigravityTranscriptPath('other-id', { transcriptPath: transcript })).toBe(
      transcript
    )
    expect(await readIdleCompactionSessionFacts('antigravity', transcript, T0 - 1000)).toEqual({
      contextTokens: 224_000,
      compactedSince: false
    })
  })
})

describe('Antigravity rate-limit headroom gate', () => {
  const future = Date.now() + 30 * 60_000
  const past = Date.now() - 60_000

  function antigravityLimits(overrides: Partial<ProviderRateLimits> = {}): ProviderRateLimits {
    return {
      provider: 'antigravity',
      session: null,
      weekly: null,
      updatedAt: Date.now(),
      error: null,
      status: 'ok',
      ...overrides
    }
  }

  it('skips when Gemini 5h or weekly window is >= 98% and not yet reset', () => {
    const spent5h = antigravityLimits({
      buckets: [
        {
          name: 'Gemini - 5h',
          group: 'Gemini',
          usedPercent: 98,
          windowMinutes: 300,
          resetsAt: future,
          resetDescription: null
        },
        {
          name: 'Gemini - Weekly',
          group: 'Gemini',
          usedPercent: 20,
          windowMinutes: 10_080,
          resetsAt: future,
          resetDescription: null
        }
      ]
    })
    expect(isAntigravityRateLimitExhausted(spent5h)).toBe(true)

    const spentWeekly = antigravityLimits({
      buckets: [
        {
          name: 'Gemini - 5h',
          group: 'Gemini',
          usedPercent: 10,
          windowMinutes: 300,
          resetsAt: future,
          resetDescription: null
        },
        {
          name: 'Gemini - Weekly',
          group: 'Gemini',
          usedPercent: 100,
          windowMinutes: 10_080,
          resetsAt: null,
          resetDescription: null
        }
      ]
    })
    expect(isAntigravityRateLimitExhausted(spentWeekly)).toBe(true)

    const healthyGeminiWithExhausted3p = antigravityLimits({
      session: { usedPercent: 100, windowMinutes: 300, resetsAt: future, resetDescription: null },
      buckets: [
        {
          name: 'Gemini - 5h',
          group: 'Gemini',
          usedPercent: 45,
          windowMinutes: 300,
          resetsAt: future,
          resetDescription: null
        },
        {
          name: 'Claude - 5h',
          group: 'Claude',
          usedPercent: 100,
          windowMinutes: 300,
          resetsAt: future,
          resetDescription: null
        }
      ]
    })
    expect(isAntigravityRateLimitExhausted(healthyGeminiWithExhausted3p)).toBe(false)

    const resetAlready = antigravityLimits({
      session: { usedPercent: 100, windowMinutes: 300, resetsAt: past, resetDescription: null }
    })
    expect(isAntigravityRateLimitExhausted(resetAlready)).toBe(false)
  })

  it('falls back to top-level session/weekly windows and never crashes when unread', async () => {
    expect(isAntigravityRateLimitExhausted(null)).toBe(false)
    expect(
      isAntigravityRateLimitExhausted(antigravityLimits({ status: 'error', error: 'offline' }))
    ).toBe(false)
    expect(
      isAntigravityRateLimitExhausted(
        antigravityLimits({
          weekly: {
            usedPercent: 99,
            windowMinutes: 10_080,
            resetsAt: future,
            resetDescription: null
          }
        })
      )
    ).toBe(true)

    expect(await antigravityIdleCompactionLimitSpent(null)).toBe(false)
    expect(
      await antigravityIdleCompactionLimitSpent({
        fetchInactiveClaudeAccountsOnOpen: vi.fn(),
        getState: vi.fn().mockRejectedValue(new Error('not ready'))
      } as never)
    ).toBe(false)
  })

  it('blocks structured Antigravity idle compaction when rateLimits.antigravity is >= 98%', async () => {
    const record = {
      sessionId: 'chat-agy',
      provider: 'antigravity',
      location: { wslDistro: null },
      accountHome: { variable: 'GEMINI_HOME', path: '/Users/me/.gemini' }
    } as unknown as AgentSessionRecord
    const host = {
      deps: {
        usageLimitAutoContinue: { accountUsage: vi.fn().mockResolvedValue(null) },
        store: { getRecord: vi.fn() }
      },
      loadedSessionIds: () => ['chat-agy'],
      readUsageLimitCut: vi.fn().mockResolvedValue(null)
    } as never

    const spentLimits = {
      fetchInactiveClaudeAccountsOnOpen: vi.fn(),
      getState: vi.fn().mockResolvedValue({
        antigravity: antigravityLimits({
          session: { usedPercent: 98, windowMinutes: 300, resetsAt: future, resetDescription: null }
        })
      })
    } as never

    expect(await idleCompactionLimitSpent(host, record, spentLimits)).toBe(true)
    expect(await idleCompactionLimitSpent(host, record, null)).toBe(false)
  })
})

describe('IdleCompactionScheduler for Antigravity terminal and structured chats', () => {
  it('types /compact in terminal agy panes resolved by session id, and holds when quota is spent', async () => {
    let now = T0
    const timers: (() => void)[] = []
    const sent: string[] = []
    const logs: string[] = []
    let quotaSpent = false

    const scheduler = new IdleCompactionScheduler({
      now: () => now,
      setTimer: (run) => {
        timers.push(run)
        return { cancel: () => {} }
      },
      minTokens: 200_000,
      allowedBySettings: async () => true,
      resolveTranscriptPath: async (agent, sessionId) =>
        agent === 'antigravity'
          ? `/home/me/.gemini/antigravity-cli/brain/${sessionId}/transcript.jsonl`
          : null,
      readFacts: async () => ({ contextTokens: 250_000, compactedSince: false }),
      limitSpent: async () => quotaSpent,
      terminalHandle: () => 'term_agy',
      inputHold: () => null,
      sendCompact: async (handle) => {
        sent.push(handle)
      },
      chats: {
        source: async () => ({ transcriptPath: null, configDir: null }),
        readFacts: async () => ({ contextTokens: null, compactedSince: false }),
        hold: () => null,
        compact: async () => false
      },
      log: (line) => logs.push(line)
    })

    const doneEvent = {
      paneKey: 'tab:agy',
      connectionId: null,
      source: 'antigravity',
      receivedAt: T0,
      stateStartedAt: T0,
      turnEndedAt: T0,
      providerSession: { key: 'conversation_id', id: 'conv-123' },
      payload: { state: 'done', prompt: 'done', agentType: 'antigravity' }
    } as EnrichedAgentHookEventPayload

    scheduler.onStatus(doneEvent)
    expect(timers).toHaveLength(1)
    now = T0 + IDLE_COMPACTION_DELAY_MS
    timers[0]!()
    await new Promise((resolve) => setImmediate(resolve))
    expect(sent).toEqual(['term_agy'])
    expect(logs[0]).toContain('compacted agent=antigravity')

    // When Antigravity quota is exhausted, terminal compaction is held instead of typing /compact.
    quotaSpent = true
    now = T0 + IDLE_COMPACTION_DELAY_MS + 10_000
    scheduler.onStatus({ ...doneEvent, stateStartedAt: now, turnEndedAt: now })
    expect(timers).toHaveLength(2)
    now += IDLE_COMPACTION_DELAY_MS
    timers[1]!()
    await new Promise((resolve) => setImmediate(resolve))
    expect(sent).toEqual(['term_agy'])
    expect(logs[1]).toContain('held agent=antigravity')
  })

  it('compacts structured Antigravity chats at rest', async () => {
    let now = T0
    const timers: (() => void)[] = []
    const compacted: unknown[] = []
    const logs: string[] = []

    const scheduler = new IdleCompactionScheduler({
      now: () => now,
      setTimer: (run) => {
        timers.push(run)
        return { cancel: () => {} }
      },
      minTokens: 200_000,
      allowedBySettings: async () => true,
      readFacts: () => Promise.reject(new Error('unused for structured chat')),
      terminalHandle: () => null,
      inputHold: () => null,
      sendCompact: () => Promise.reject(new Error('unused for structured chat')),
      chats: {
        source: async () => ({ transcriptPath: '/tmp/transcript.jsonl', configDir: null }),
        readFacts: async () => ({ contextTokens: 310_000, compactedSince: false }),
        hold: () => null,
        compact: async (chat) => compacted.push(chat) > 0
      },
      log: (line) => logs.push(line)
    })

    scheduler.onStatus({
      paneKey: 'chat:agy-1',
      tabId: structuredAgentSessionTabId('agy-chat-1'),
      connectionId: null,
      structuredHost: 'owned',
      receivedAt: T0,
      stateStartedAt: T0,
      providerSession: { key: 'conversation_id', id: 'conv-structured-1' },
      payload: { state: 'done', prompt: 'p', agentType: 'antigravity' }
    } as EnrichedAgentHookEventPayload)

    expect(timers).toHaveLength(1)
    now = T0 + IDLE_COMPACTION_DELAY_MS
    timers[0]!()
    await new Promise((resolve) => setImmediate(resolve))
    expect(compacted).toEqual([{ sessionId: 'agy-chat-1', providerSessionId: 'conv-structured-1' }])
    expect(logs[0]).toContain('compacted agent=antigravity')
  })
})
