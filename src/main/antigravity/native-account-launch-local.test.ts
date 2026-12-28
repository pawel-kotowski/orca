import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV } from '../../shared/antigravity-workspace-account'

const mocks = vi.hoisted(() => ({
  exists: true,
  home: '/Users/me',
  vault: {
    accounts: [
      { id: 'acc-1', email: 'one@example.com' },
      { id: 'acc-2', email: 'two@example.com' }
    ],
    selectedAccountId: 'acc-1' as string | null
  },
  listAccounts: vi.fn(),
  selectAccount: vi.fn(),
  prepareForLaunch: vi.fn()
}))

vi.mock('../credentials/credential-file-io', () => ({
  credentialFileExists: async () => mocks.exists
}))
vi.mock('../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => mocks.home })
}))
vi.mock('./credentials/native-credential-backend', () => ({
  isAntigravityFileStorageHost: () => false
}))
vi.mock('./accounts/native-account-host', () => ({
  getAntigravityAccountVaultPath: () => '/tmp/vault',
  getAntigravityAccountService: async () => ({
    readSelection: async () => ({
      selectedAccountId: mocks.vault.selectedAccountId,
      accountIds: mocks.vault.accounts.map(({ id }) => id)
    }),
    listAccounts: mocks.listAccounts,
    selectAccount: mocks.selectAccount,
    prepareForLaunch: mocks.prepareForLaunch
  })
}))

import { prepareAntigravityAccountForLaunch } from './accounts/native-account-launch'

beforeEach(() => {
  mocks.exists = true
  mocks.vault = {
    accounts: [
      { id: 'acc-1', email: 'one@example.com' },
      { id: 'acc-2', email: 'two@example.com' }
    ],
    selectedAccountId: 'acc-1'
  }
  mocks.listAccounts.mockReset().mockResolvedValue({ activeAccountId: 'acc-1' })
  mocks.selectAccount.mockReset().mockResolvedValue({ activeAccountId: 'acc-2' })
  mocks.prepareForLaunch.mockReset().mockResolvedValue(undefined)
})

describe('prepareAntigravityAccountForLaunch workspace account selection', () => {
  it('is a clean no-op when the requested workspace account is already active', async () => {
    await prepareAntigravityAccountForLaunch({
      launchAgent: 'antigravity',
      env: { HOME: '/Users/me', [ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV]: 'acc-1' },
      envIsComplete: true
    })
    expect(mocks.listAccounts).toHaveBeenCalledTimes(1)
    expect(mocks.selectAccount).not.toHaveBeenCalled()
    expect(mocks.prepareForLaunch).not.toHaveBeenCalled()
  })

  it('switches to a second account when requested and present in the host vault', async () => {
    await prepareAntigravityAccountForLaunch({
      launchAgent: 'antigravity',
      env: { HOME: '/Users/me', [ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV]: 'acc-2' },
      envIsComplete: true
    })
    expect(mocks.listAccounts).toHaveBeenCalledTimes(1)
    expect(mocks.selectAccount).toHaveBeenCalledWith('acc-2')
    expect(mocks.prepareForLaunch).not.toHaveBeenCalled()
  })

  it('falls back to host selection when requested account is absent from the vault', async () => {
    await prepareAntigravityAccountForLaunch({
      launchAgent: 'antigravity',
      env: { HOME: '/Users/me', [ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV]: 'deleted-acc' },
      envIsComplete: true
    })
    expect(mocks.selectAccount).not.toHaveBeenCalled()
    expect(mocks.prepareForLaunch).toHaveBeenCalledTimes(1)

    mocks.prepareForLaunch.mockClear()
    mocks.vault.selectedAccountId = null
    await prepareAntigravityAccountForLaunch({
      launchAgent: 'antigravity',
      env: { HOME: '/Users/me', [ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV]: 'deleted-acc' },
      envIsComplete: true
    })
    expect(mocks.prepareForLaunch).not.toHaveBeenCalled()
  })
})
