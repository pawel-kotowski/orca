import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import type { AppState } from '@/store/types'
import { projectDefaultClaudeAccountId } from '../../../shared/claude-workspace-account'
import { projectDefaultAntigravityAccountId } from '../../../shared/antigravity-workspace-account'
import { getRepoIdFromWorktreeId } from '../../../shared/worktree/id'
import { projectMatchesRepo } from '../../../shared/project/project-repo-match'
import { getProjectIdentityKey } from '../../../shared/project/host-setup/project-host-setup-projection'
import { getProjectHostSetupProjectionFromState } from '@/store/projects/project-host-setup-selector'

type State = Pick<AppState, 'repos' | 'settings'> &
  Partial<Pick<AppState, 'projects' | 'projectHostSetups' | 'rateLimits'>>

export type ProjectDefaultAccountIdentity = Pick<ClaudeManagedAccount, 'id' | 'email'>

/**
 * The default subscription of the project a workspace belongs to, wherever the workspace
 * runs (Paweł, 2026-11-10: "I always have to open chrome in profile that is default for given
 * project", whatever account the chat itself uses). Checks the project's default Claude account
 * first, falling back to its default Antigravity account for Antigravity-only projects.
 */
export function projectDefaultClaudeAccount(
  state: State,
  worktreeId: string | null | undefined
): ProjectDefaultAccountIdentity | null {
  const settings = state.settings
  if (!settings || !worktreeId || !state.repos) {
    return null
  }
  const repoId = getRepoIdFromWorktreeId(worktreeId)
  const { projects, setups } = getProjectHostSetupProjectionFromState(state)
  const record = state.repos.find((entry) => entry.id === repoId)
  const projectId =
    setups.find((setup) => setup.repoId === repoId)?.projectId ??
    projects.find((entry) => projectMatchesRepo(entry, repoId))?.id ??
    (record ? getProjectIdentityKey(record) : undefined)
  const project = projectId ? projects.find((entry) => entry.id === projectId) : undefined
  const repoIds = new Set<string>([repoId])
  for (const setup of setups) {
    if (projectId && setup.projectId === projectId) {
      repoIds.add(setup.repoId)
    }
  }
  for (const repo of state.repos) {
    if (
      (project && projectMatchesRepo(project, repo.id)) ||
      (projectId && getProjectIdentityKey(repo) === projectId)
    ) {
      repoIds.add(repo.id)
    }
  }
  const accounts = settings.claudeManagedAccounts ?? []
  for (const candidate of repoIds) {
    const accountId = projectDefaultClaudeAccountId(settings, candidate)
    const account = accountId ? accounts.find((entry) => entry.id === accountId) : undefined
    if (account) {
      return account
    }
  }
  const antigravityAccounts = state.rateLimits?.antigravityAccounts ?? []
  for (const candidate of repoIds) {
    const accountId = projectDefaultAntigravityAccountId(settings, candidate)
    const account = accountId
      ? antigravityAccounts.find((entry) => entry.accountId === accountId && Boolean(entry.email))
      : undefined
    if (account?.email) {
      return { id: account.accountId, email: account.email }
    }
  }
  return null
}
