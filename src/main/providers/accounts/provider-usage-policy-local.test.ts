import { describe, expect, it } from 'vitest'
import { resolveLocalProviderUsagePolicy } from './provider-usage-policy-local'

const settings = { disabledTuiAgents: [], claudeManagedAccounts: [], codexManagedAccounts: [] }
const context = { hasPairedViewer: false }

describe('resolveLocalProviderUsagePolicy', () => {
  it('polls Antigravity with its status-bar item hidden', () => {
    expect(
      resolveLocalProviderUsagePolicy(
        'antigravity',
        settings,
        { statusBarVisible: true, statusBarItems: ['ssh', 'codex'] },
        context as never
      )
    ).toBe('enabled')
  })

  it('stops polling Antigravity when the agent is disabled', () => {
    expect(
      resolveLocalProviderUsagePolicy(
        'antigravity',
        { ...settings, disabledTuiAgents: ['antigravity'] },
        { statusBarVisible: true, statusBarItems: ['antigravity'] },
        context as never
      )
    ).toBe('disabled')
  })
})
