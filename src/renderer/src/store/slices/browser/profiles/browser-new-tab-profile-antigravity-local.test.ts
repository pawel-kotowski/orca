import { describe, expect, it, vi } from 'vitest'
import type { ClaudeManagedAccount } from '../../../../../../shared/agent-accounts/managed-account-types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'

vi.mock('@/store/projects/project-host-setup-selector', () => ({
  getProjectHostSetupProjectionFromState: (state: { projects: unknown }) => ({
    projects: state.projects,
    setups: []
  })
}))

import { rememberHostAntigravityAccounts } from '@/lib/antigravity-host-accounts-snapshot-local'
import { resolveNewBrowserTabProfile } from './browser-new-tab-profile'

rememberHostAntigravityAccounts('local', {
  accounts: [
    {
      id: 'ag-work',
      email: 'pawel@robotec.ai',
      subject: null,
      authMethod: 'oauth',
      createdAt: 0,
      updatedAt: 0
    }
  ],
  activeAccountId: 'ag-work',
  selectedAccountId: 'ag-work',
  currentAccount: null
})

const kyotu = { id: 'acct-kyotu', email: 'Pawel@KyotuTechnology.com' } as ClaudeManagedAccount

function makeState() {
  const ensure = vi.fn(() => ({ sessionProfileId: 'managed' }))
  const value = {
    settings: {
      browserProfileScope: 'account',
      claudeManagedAccounts: [kyotu],
      claudeAccountDefaultByRepoId: { 'repo-both': 'acct-kyotu' },
      antigravityAccountDefaultByRepoId: {
        'repo-ag-only': 'ag-work',
        'repo-both': 'ag-work'
      }
    },
    repos: [
      { id: 'repo-ag-only', displayName: 'ag-only' },
      { id: 'repo-both', displayName: 'both' },
      { id: 'repo-none', displayName: 'none' }
    ],
    projects: [],
    browserSessionProfilesByHostId: {},
    browserDefaultProfileIdByHostId: {},
    worktreesByRepo: {},
    ensureManagedBrowserSessionProfile: ensure
  }
  return { value: value as unknown as Parameters<typeof resolveNewBrowserTabProfile>[0], ensure }
}

describe('per-account browser profile Antigravity fallback', () => {
  it('routes an Antigravity-only project to its default Antigravity account profile', () => {
    const { value, ensure } = makeState()
    resolveNewBrowserTabProfile(value, 'repo-ag-only::/w/ag', LOCAL_EXECUTION_HOST_ID)
    expect(ensure).toHaveBeenCalledWith({ kind: 'account', id: 'pawel@robotec.ai' }, 'robotec')
  })

  it('prefers the project default Claude account when both Claude and Antigravity defaults exist', () => {
    const { value, ensure } = makeState()
    resolveNewBrowserTabProfile(value, 'repo-both::/w/both', LOCAL_EXECUTION_HOST_ID)
    expect(ensure).toHaveBeenCalledWith(
      { kind: 'account', id: 'pawel@kyotutechnology.com' },
      'kyotutechnology'
    )
  })

  it('preserves mac-owner Personal profile when neither Claude nor Antigravity default is set', () => {
    const { value, ensure } = makeState()
    resolveNewBrowserTabProfile(value, 'repo-none::/w/none', LOCAL_EXECUTION_HOST_ID)
    expect(ensure).toHaveBeenCalledWith({ kind: 'account', id: 'mac-owner' }, 'Personal')
  })
})
