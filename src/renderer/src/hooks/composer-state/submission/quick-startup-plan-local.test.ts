import { describe, expect, it } from 'vitest'
import { CLAUDE_WORKSPACE_ACCOUNT_ENV } from '../../../../../shared/agent-launch/startup/claude-launch-account-env'
import { ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV } from '../../../../../shared/antigravity-workspace-account'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import { buildQuickComposerStartup } from './quick-startup-plan'

function startup(
  agent: TuiAgent,
  claudeAccountId: string | null,
  antigravityAccountId: string | null = null
) {
  return buildQuickComposerStartup({
    agent,
    prompt: '',
    draftPrompt: null,
    settings: null,
    launchHost: { kind: 'known', platform: 'darwin', hostKind: 'local' },
    isRemote: false,
    tabWindowsShell: undefined,
    telemetrySource: undefined,
    claudeAccountId,
    antigravityAccountId
  })
}

describe('the composer startup for a workspace account', () => {
  it('asks the startup spawn for the picked account, on Claude only', () => {
    const claude = startup('claude', 'mos-account')
    expect(claude.startupPlan?.env?.[CLAUDE_WORKSPACE_ACCOUNT_ENV]).toBe('mos-account')
    expect(claude.backendStartup?.env?.[CLAUDE_WORKSPACE_ACCOUNT_ENV]).toBe('mos-account')
    expect(startup('codex', 'mos-account').startupPlan?.env ?? {}).not.toHaveProperty(
      CLAUDE_WORKSPACE_ACCOUNT_ENV
    )
    expect(startup('claude', null).startupPlan?.env ?? {}).not.toHaveProperty(
      CLAUDE_WORKSPACE_ACCOUNT_ENV
    )
  })

  it('passes ORCA_ANTIGRAVITY_WORKSPACE_ACCOUNT_ID on Antigravity only when selected', () => {
    const ag = startup('antigravity', null, 'ag-account')
    expect(ag.startupPlan?.env?.[ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV]).toBe('ag-account')
    expect(ag.backendStartup?.env?.[ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV]).toBe('ag-account')
    expect(startup('claude', null, 'ag-account').startupPlan?.env ?? {}).not.toHaveProperty(
      ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV
    )
    expect(startup('antigravity', null, null).startupPlan?.env ?? {}).not.toHaveProperty(
      ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV
    )
  })
})
