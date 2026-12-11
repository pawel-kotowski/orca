import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import type { ClaudeFolderLogin } from './claude-account-folder'
import type * as ClaudeAccountFolder from './claude-account-folder'

const folderLogin = vi.hoisted(() => ({ current: null as ClaudeFolderLogin | null }))

vi.mock('./claude-account-folder', async (importOriginal) => ({
  ...(await importOriginal<typeof ClaudeAccountFolder>()),
  readClaudeFolderLoginAsync: async () => folderLogin.current
}))

const { ClaudeAccountRegistration } = await import('./claude-account-registration')

function account(id: string, email: string): ClaudeManagedAccount {
  return {
    id,
    email,
    organizationUuid: null,
    organizationName: null,
    managedAuthPath: `/profiles/${id}`,
    managedAuthRuntime: 'host',
    wslDistro: null,
    wslLinuxAuthPath: null,
    authMethod: 'subscription-oauth',
    createdAt: 1,
    updatedAt: 1,
    lastAuthenticatedAt: 1
  } as ClaudeManagedAccount
}

function registration(accounts: ClaudeManagedAccount[]) {
  const saveSettings = vi.fn()
  const deps = {
    store: { getSettings: () => ({ claudeManagedAccounts: accounts }) },
    rateLimits: { evictInactiveClaudeCache: vi.fn() },
    runtimeAuth: {
      prepareAccountFolder: vi.fn(async (id: string) => ({
        readPath: `/profiles/${id}`,
        configDir: `/profiles/${id}`
      })),
      removeAccountFolder: vi.fn(),
      syncForCurrentSelection: vi.fn()
    },
    selection: {
      findAccount: (id: string) => accounts.find((entry) => entry.id === id),
      requireAccount: (id: string) => accounts.find((entry) => entry.id === id)!,
      // As after a wrong sign-in: the other account's own folder is signed out, so no row lists it.
      list: () => ({ accounts: [] }),
      saveSettings,
      refreshUsage: vi.fn()
    }
  }
  return { registration: new ClaudeAccountRegistration(deps as never), saveSettings }
}

describe('signing in a saved Claude account again', () => {
  beforeEach(() => {
    folderLogin.current = null
  })

  it('refuses a login of another email and keeps the account as it was', async () => {
    const { registration: r, saveSettings } = registration([
      account('kyotu', 'me@kyotu.example'),
      account('personal', 'me@personal.example')
    ])
    folderLogin.current = {
      email: 'me@personal.example',
      organizationUuid: null,
      organizationName: null
    }
    await expect(r.finish({ accountId: 'kyotu', runtime: 'host' })).rejects.toThrow(
      'You signed in as me@personal.example, but this account is me@kyotu.example.'
    )
    expect(saveSettings).not.toHaveBeenCalled()
  })

  it('saves a login of the same email, whatever its case or organization', async () => {
    const { registration: r, saveSettings } = registration([account('kyotu', 'me@kyotu.example')])
    folderLogin.current = {
      email: 'Me@Kyotu.example',
      organizationUuid: 'org-2',
      organizationName: 'Other org'
    }
    await r.finish({ accountId: 'kyotu', runtime: 'host' })
    expect(saveSettings).toHaveBeenCalledOnce()
    const saved = saveSettings.mock.calls[0][0].claudeManagedAccounts as ClaudeManagedAccount[]
    expect(saved.find((entry) => entry.id === 'kyotu')?.organizationUuid).toBe('org-2')
  })

  it('adds a new account under whatever login signed in', async () => {
    const { registration: r, saveSettings } = registration([])
    folderLogin.current = {
      email: 'new@example.com',
      organizationUuid: null,
      organizationName: null
    }
    await r.finish({ accountId: 'fresh', runtime: 'host' })
    const saved = saveSettings.mock.calls[0][0].claudeManagedAccounts as ClaudeManagedAccount[]
    expect(saved[0]?.email).toBe('new@example.com')
  })
})
