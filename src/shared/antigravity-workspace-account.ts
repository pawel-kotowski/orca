import type { GlobalSettings } from './settings/global-settings-types'
import { getRepoIdFromWorktreeId } from './worktree/id'

/** Names the Antigravity account one launch asked for; launch preparation reads it when set. */
export const ANTIGRAVITY_WORKSPACE_ACCOUNT_ENV = 'ORCA_ANTIGRAVITY_WORKSPACE_ACCOUNT_ID'

export type AntigravityWorkspaceAccountSettings = Partial<
  Pick<GlobalSettings, 'antigravityAccountByWorktreeId' | 'antigravityAccountDefaultByRepoId'>
>

/** A workspace's own Antigravity account id, else its project's default; null follows the host selection. */
export function workspaceAntigravityAccountId(
  settings: AntigravityWorkspaceAccountSettings,
  worktreeId: string | null | undefined,
  knownAccountIds?: ReadonlySet<string>
): string | null {
  if (!worktreeId) {
    return null
  }
  const accountId = settings.antigravityAccountByWorktreeId?.[worktreeId]
  if (accountId && (!knownAccountIds || knownAccountIds.has(accountId))) {
    return accountId
  }
  return projectDefaultAntigravityAccountId(
    settings,
    getRepoIdFromWorktreeId(worktreeId),
    knownAccountIds
  )
}

export function projectDefaultAntigravityAccountId(
  settings: AntigravityWorkspaceAccountSettings,
  repoId: string | null | undefined,
  knownAccountIds?: ReadonlySet<string>
): string | null {
  const accountId = repoId ? settings.antigravityAccountDefaultByRepoId?.[repoId] : undefined
  if (accountId && (!knownAccountIds || knownAccountIds.has(accountId))) {
    return accountId
  }
  return null
}

/** Settings records are replaced whole, so every write builds the next copy. */
export function withAntigravityAccountEntry(
  record: Readonly<Record<string, string>> | undefined,
  key: string,
  accountId: string | null
): Record<string, string> {
  const next = { ...record }
  if (accountId) {
    next[key] = accountId
  } else {
    delete next[key]
  }
  return next
}
