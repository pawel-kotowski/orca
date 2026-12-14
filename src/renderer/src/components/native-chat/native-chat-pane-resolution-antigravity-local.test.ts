import { describe, expect, it } from 'vitest'
import type { NativeChatStatusReportMemory } from '../../../../shared/native-chat/input/session-options/native-chat-status-session-options'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import {
  isNativeChatSupportedAgent,
  resolveNativeChatTranscriptAgent
} from '../../../../shared/native-chat/native-chat-agent-support'
import { canToggleNativeChat } from '../../../../shared/native-chat/native-chat-availability'
import { resolveNativeChatSession } from './pane/routing/native-chat-pane-resolution'
import { resolveNativeChatToggleShortcutDetectedAgent } from './pane/routing/use-native-chat-toggle-shortcut'
import {
  ANTIGRAVITY_DEFAULT_CONTEXT_WINDOW_TOKENS,
  antigravityTranscriptContextUsageSummary
} from './native-chat-antigravity-context-usage-local'
import { takeAntigravityTerminalSessionReport } from './session/options/terminal/antigravity-terminal-session-options-local'

describe('Antigravity terminal-backed native chat resolution', () => {
  it('marks antigravity as a supported native chat transcript agent', () => {
    expect(isNativeChatSupportedAgent('antigravity')).toBe(true)
    expect(resolveNativeChatTranscriptAgent('antigravity')).toBe('antigravity')
    expect(
      canToggleNativeChat({
        contentType: 'terminal',
        launchAgent: 'antigravity',
        nativeChatTranscriptIsLocalReadable: true
      })
    ).toBe(true)
    expect(
      canToggleNativeChat({
        contentType: 'terminal',
        launchAgent: 'antigravity',
        nativeChatTranscriptIsLocalReadable: false
      })
    ).toBe(false)
  })

  it('resolves live and sleeping Antigravity terminal panes', () => {
    const sleepingSession = {
      agent: 'antigravity' as const,
      providerSession: {
        key: 'conversation_id' as const,
        id: 'conv-123',
        transcriptPath:
          '/Users/pawel/.gemini/antigravity-cli/brain/conv-123/.system_generated/logs/transcript.jsonl'
      }
    }
    expect(
      resolveNativeChatSession({
        paneKey: 'tab-1:leaf-1',
        ptyId: 'pty-1',
        launchAgent: 'antigravity',
        sleepingSession
      })
    ).toEqual({
      agent: 'antigravity',
      sessionId: 'conv-123',
      transcriptPath: sleepingSession.providerSession.transcriptPath,
      ptyId: 'pty-1',
      paneKey: 'tab-1:leaf-1'
    })

    expect(
      resolveNativeChatSession({
        paneKey: 'tab-1:leaf-1',
        ptyId: null,
        sleepingSession
      })
    ).toMatchObject({
      agent: 'antigravity',
      sessionId: 'conv-123'
    })

    expect(
      resolveNativeChatToggleShortcutDetectedAgent({
        terminalTabId: 'tab-1',
        terminalLayout: {
          root: { type: 'leaf', leafId: 'leaf-1' },
          activeLeafId: 'leaf-1',
          ptyIdsByLeafId: {}
        } as never,
        agentStatusByPaneKey: new Map(),
        sleepingAgentSessionsByPaneKey: { 'tab-1:leaf-1': { agent: 'antigravity' } }
      })
    ).toBe('antigravity')
  })

  it('computes Antigravity context usage over the 1M default Gemini window', () => {
    const messages: NativeChatMessage[] = [
      {
        id: 'step:1',
        role: 'assistant',
        blocks: [{ type: 'text', text: 'Done' }],
        timestamp: 1,
        source: 'transcript',
        model: 'gemini-4-neon-high',
        usage: {
          inputTokens: 20_000,
          cacheCreationInputTokens: 0,
          cacheReadInputTokens: 130_000,
          outputTokens: 500
        }
      }
    ]
    expect(antigravityTranscriptContextUsageSummary(messages)).toEqual({
      usedTokens: 150_000,
      windowTokens: ANTIGRAVITY_DEFAULT_CONTEXT_WINDOW_TOKENS,
      percentage: 15,
      estimated: false,
      rows: []
    })
    expect(
      antigravityTranscriptContextUsageSummary(messages, { 'gemini-4-neon-high': 500_000 })
    ).toEqual({
      usedTokens: 150_000,
      windowTokens: 500_000,
      percentage: 30,
      estimated: false,
      rows: []
    })
  })

  it('derives model and effort from Antigravity transcript model slugs and deduplicates reports', () => {
    const memory: NativeChatStatusReportMemory = new Map()
    const first = takeAntigravityTerminalSessionReport(memory, 'pty-1', [], {
      transcriptModel: 'gemini-4-neon-high',
      sessionId: 'conv-1'
    })
    expect(first).toEqual({
      values: { model: 'gemini-4-neon-high', effort: 'high' },
      forNewModel: { effort: 'high' }
    })
    expect(
      takeAntigravityTerminalSessionReport(memory, 'pty-1', [], {
        transcriptModel: 'gemini-4-neon-high',
        sessionId: 'conv-1'
      })
    ).toBeNull()
    expect(
      takeAntigravityTerminalSessionReport(memory, 'pty-1', [], {
        transcriptModel: 'gemini-4-neon-low',
        sessionId: 'conv-1'
      })
    ).toEqual({
      values: { model: 'gemini-4-neon-low', effort: 'low' },
      forNewModel: { effort: 'low' }
    })
  })
})
