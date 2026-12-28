import { SessionMcpTools } from '../mcp-servers/session-mcp-tools'
import { describe, expect, it, vi } from 'vitest'
import type { AgentLaunchIntent } from '../../shared/agent-launch/contracts/agent-launch-intent'
import { ANTIGRAVITY_ACP_DIALECT } from '../acp/acp-dialects/antigravity-dialect'
import { applyAcpChatLaunchProfileEnv } from '../acp/launch/acp-chat-launch-profile-local'
import { acpStructuredLaunchPart } from '../acp/launch/acp-structured-launch-resolution'
import { acpStructuredAgentDefinition } from '../acp/session/acp-structured-agent-definitions'
import { assertChatLaunchProfileAdmissible } from '../agent-launch/agent-launch-surface-factories'
import { nextChatLaunchProfile } from '../runtime/rpc/methods/structured-sessions/conversation/structured-agent-session-chat-control'
import { ANTIGRAVITY_LAUNCH_SPEC } from './acp/antigravity-acp-launch-spec'
import {
  antigravityChatProfileArgsRefusal,
  expandAntigravityChatProfileEnv,
  readAntigravityChatLaunchProfileParts
} from './antigravity-chat-launch-profile-local'

describe('Antigravity ACP compaction support', () => {
  // Why no instructions: agy runs text after `/compact` as another turn (upstream #53198).
  it('enables compaction without compactionInstructions on Antigravity launch specs', () => {
    expect(ANTIGRAVITY_LAUNCH_SPEC.compaction).toBe(true)
    expect(ANTIGRAVITY_LAUNCH_SPEC.hostBackend.spec.compaction).toBe(true)
    expect(
      (ANTIGRAVITY_LAUNCH_SPEC.hostBackend.spec as { compactionInstructions?: boolean })
        .compactionInstructions
    ).not.toBe(true)
    const def = acpStructuredAgentDefinition(ANTIGRAVITY_LAUNCH_SPEC)
    expect(def.capabilities.compact).toBe(true)
    expect(def.capabilities.compactInstructions).toBe(false)
  })

  it('classifies skipped and failed compaction text replies in ANTIGRAVITY_ACP_DIALECT', () => {
    expect(ANTIGRAVITY_ACP_DIALECT.compactionReply?.('Nothing to compact.')).toEqual({
      outcome: 'skipped',
      detail: 'Nothing to compact.'
    })
    expect(
      ANTIGRAVITY_ACP_DIALECT.compactionReply?.('Compaction failed: nothing to compact')
    ).toEqual({
      outcome: 'skipped',
      detail: 'nothing to compact'
    })
    expect(ANTIGRAVITY_ACP_DIALECT.compactionReply?.('Compaction failed: upstream 500')).toEqual({
      outcome: 'failed',
      detail: 'Compaction failed: upstream 500'
    })
    expect(ANTIGRAVITY_ACP_DIALECT.compactionReply?.('Compacted 42 messages.')).toBeUndefined()
  })
})

describe('assertChatLaunchProfileAdmissible and nextChatLaunchProfile for Antigravity', () => {
  const baseIntent = (overrides: Partial<AgentLaunchIntent> = {}): AgentLaunchIntent =>
    ({
      agent: 'antigravity',
      surface: 'chat',
      target: { kind: 'existing', worktreeId: 'wt-1' },
      ...overrides
    }) as AgentLaunchIntent

  it('allows Antigravity structured chat launches with --chat-profile and --resume', () => {
    expect(() =>
      assertChatLaunchProfileAdmissible(
        baseIntent({
          chatLaunchProfile: {
            args: ['--add-dir', '/extra', '--sandbox'],
            env: { SLACK_BOT_ID: 'bot-1', PATH: '/opt/bin:${PATH}' },
            appendSystemPromptFile: '/state/slack-agent.md'
          },
          resumeFrom: { providerSessionId: 'conv-1', takeOverClosedChat: true }
        }),
        'structured'
      )
    ).not.toThrow()
  })

  it('refuses terminal surface, unsupported agents, claudeConfigDir, and Orca-owned flags', () => {
    expect(() =>
      assertChatLaunchProfileAdmissible(
        baseIntent({ surface: 'terminal', resumeFrom: { providerSessionId: 'conv-1' } }),
        'terminal'
      )
    ).toThrow(/--surface chat/)

    expect(() =>
      assertChatLaunchProfileAdmissible(
        baseIntent({ agent: 'codex', resumeFrom: { providerSessionId: 'conv-1' } }),
        'structured'
      )
    ).toThrow(/Claude and Antigravity chats only/)

    expect(() =>
      assertChatLaunchProfileAdmissible(
        baseIntent({ chatLaunchProfile: { claudeConfigDir: '/tmp/claude' } }),
        'structured'
      )
    ).toThrow(/--claude-config-dir is for Claude chats only/)

    expect(antigravityChatProfileArgsRefusal(['--conversation', 'abc'])).toMatch(/--resume/)
    expect(antigravityChatProfileArgsRefusal(['-conversation=abc'])).toMatch(/--resume/)
    expect(antigravityChatProfileArgsRefusal(['-r', 'abc'])).toMatch(/--resume/)
    expect(antigravityChatProfileArgsRefusal(['--dangerously-skip-permissions'])).toMatch(
      /--permission-mode/
    )
    expect(antigravityChatProfileArgsRefusal(['--stdio'])).toMatch(/managed by Orca/)
    expect(
      antigravityChatProfileArgsRefusal(['--add-dir', '/tmp/a', '--disable-telemetry'])
    ).toBeNull()
  })

  it('validates Antigravity args without Claude-only checks in nextChatLaunchProfile', () => {
    expect(
      nextChatLaunchProfile(
        null,
        { profile: { args: ['--add-dir', '/extra', '--sandbox'], env: { FOO: '1' } } },
        'antigravity'
      )
    ).toEqual({
      args: ['--add-dir', '/extra', '--sandbox'],
      env: { FOO: '1' }
    })

    expect(() =>
      nextChatLaunchProfile(null, { profile: { args: ['--conversation', 'id-1'] } }, 'antigravity')
    ).toThrow(/--resume/)

    expect(() =>
      nextChatLaunchProfile(null, { claudeConfigDir: '/tmp/claude' }, 'antigravity')
    ).toThrow(/Claude chats only/)
  })
})

describe('ACP structured launch profile application for Antigravity', () => {
  it('expands ${VAR} env values and reads appendSystemPromptFile', async () => {
    expect(
      expandAntigravityChatProfileEnv(
        { PATH: '/custom/bin:${PATH}', TOKEN: 'abc', MISSING: 'x:${NOPE}' },
        { PATH: '/usr/bin' }
      )
    ).toEqual({
      PATH: '/custom/bin:/usr/bin',
      TOKEN: 'abc',
      MISSING: 'x:'
    })

    const parts = await readAntigravityChatLaunchProfileParts(
      {
        args: ['--sandbox'],
        env: { FOO: 'bar' },
        appendSystemPromptFile: '/state/prompt.md'
      },
      async () => '  Stay focused on Slack threads.  \n'
    )
    expect(parts).toEqual({
      args: ['--sandbox'],
      env: { FOO: 'bar' },
      appendSystemPrompt: 'Stay focused on Slack threads.'
    })

    const applied = applyAcpChatLaunchProfileEnv(
      { PATH: '/usr/bin' },
      ['CUSTOM_VAR', 'GEMINI_API_KEY'],
      { HOME: '/Users/me', CUSTOM_VAR: 'old' },
      { PATH: '/extra:${PATH}', CUSTOM_VAR: 'new' }
    )
    expect(applied.env).toEqual({ PATH: '/extra:/usr/bin', CUSTOM_VAR: 'new' })
    expect(applied.envToDelete).toEqual(['GEMINI_API_KEY'])
  })

  it('wires profile env, args, and appendSystemPromptFile into Antigravity ACP launch', async () => {
    const part = acpStructuredLaunchPart(ANTIGRAVITY_LAUNCH_SPEC, {
      dataDirectory: '/tmp/orca-data',
      savedSession: { hasProviderTurn: vi.fn().mockResolvedValue(false) },
      resolveCommand: () => '/usr/local/bin/agy',
      probeVersion: vi.fn().mockResolvedValue({ version: '1.6.0' }),
      inheritedEnv: { HOME: '/Users/me', PATH: '/usr/bin' },
      launchProfile: () => ({
        args: ['--add-dir', '/workspace/extra', '--sandbox'],
        env: { SLACK_AGENT: '1', PATH: '/bot/bin:${PATH}' },
        appendSystemPromptFile: '/state/slack.md'
      }),
      readProfilePromptFile: async () => 'You are the Slack assistant.'
    })

    const resolved = await part(
      {
        record: {
          sessionId: 'sess-agy-1',
          provider: 'antigravity',
          accountHome: { variable: 'GEMINI_HOME', path: '/Users/me/.gemini' },
          providerHandleChain: [],
          location: { wslDistro: null }
        },
        permissionMode: 'full-access',
        readOnly: false,
        baseEnvironment: async () => ({ HOME: '/Users/me', PATH: '/usr/bin' }),
        environment: async () => ({ HOME: '/Users/me', PATH: '/usr/bin' }),
        launchEnv: () => ({}),
        commandSettings: () => ({}),
        launchDirectory: async () => '/workspace',
        visuals: async () => null,
        linkedSkills: async () => ({ root: null, projects: [] }),
        toolServers: async () => SessionMcpTools.none,
        instructions: async () => 'Base Orca instructions.'
      } as never,
      { sessionId: 'sess-agy-1' } as never
    )

    expect(resolved.launch.args).toEqual([
      'acp',
      '--dangerously-skip-permissions',
      '--add-dir',
      '/workspace/extra',
      '--sandbox'
    ])
    expect(resolved.env.SLACK_AGENT).toBe('1')
    expect(resolved.env.PATH).toBe('/bot/bin:/usr/bin')
    expect(resolved.launch.sessionMeta).toEqual({
      antigravity: {
        systemPrompt: {
          append: 'Base Orca instructions.\n\nYou are the Slack assistant.'
        }
      }
    })
  })
})
