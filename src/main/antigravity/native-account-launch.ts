import { credentialFileExists } from '../credentials/credential-file-io'
import { resolve } from 'node:path'
import { ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV } from '../../shared/antigravity-workspace-account'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { recognizeAgentProcessFromCommandLine } from '../../shared/agent-status/process/agent-process-recognition'
import { isAntigravityFileStorageHost } from './native-credential-backend'
import { createEncryptedAntigravityAccountStore } from './native-account-store'
import { getAntigravityAccountService, getAntigravityAccountVaultPath } from './native-account-host'

export async function prepareAntigravityAccountForLaunch(args: {
  launchAgent?: string
  command?: string
  connectionId?: string | null
  isWsl?: boolean
  env?: NodeJS.ProcessEnv
  envIsComplete?: boolean
  envToDelete?: readonly string[]
}): Promise<void> {
  // Windows account selection applies the host default; the shell and agent own each launch.
  if (process.platform === 'win32') {
    return
  }
  const agent =
    args.launchAgent ??
    (args.command ? recognizeAgentProcessFromCommandLine(args.command)?.agent : null)
  // Client snapshots never select accounts for a relay or a client-selected distro.
  if (agent !== 'antigravity' || args.connectionId || args.isWsl) {
    return
  }
  const path = getAntigravityAccountVaultPath()
  if (!(await credentialFileExists(path))) {
    return
  }
  const vault = await createEncryptedAntigravityAccountStore(path).read()
  const env = args.envIsComplete ? { ...args.env } : { ...process.env, ...args.env }
  for (const key of args.envToDelete ?? []) {
    delete env[key]
  }
  const requestedAccountId = env[ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV]?.trim() || null
  const requestedInVault =
    requestedAccountId !== null &&
    vault.accounts.some((account) => account.id === requestedAccountId)
  if (!requestedInVault && !vault.selectedAccountId) {
    return
  }
  const home = env.HOME ?? env.USERPROFILE
  if (
    args.envToDelete?.some((key) => ['HOME', 'USERPROFILE'].includes(key)) ||
    (home && resolve(home) !== resolve(getAppEnvironment().getPath('home'))) ||
    isAntigravityFileStorageHost(env) !== isAntigravityFileStorageHost(process.env)
  ) {
    throw new Error(
      'This agy launch uses a different credential authority from the selected Antigravity account.'
    )
  }
  const service = await getAntigravityAccountService({ runtime: 'host' })
  if (requestedInVault && requestedAccountId) {
    const state = await service.listAccounts()
    if (state.activeAccountId !== requestedAccountId) {
      await service.selectAccount(requestedAccountId)
    }
    return
  }
  await service.prepareForLaunch()
}
