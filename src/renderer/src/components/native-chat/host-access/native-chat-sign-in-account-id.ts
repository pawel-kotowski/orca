import type { AgentSessionClaudeAccount } from '../../../../../shared/agent-session/lifecycle/accounts/agent-session-claude-account'
import {
  isHostClaudeAccount,
  launchClaudeAccountId,
  type ClaudeWorkspaceAccountSettings
} from '../../../../../shared/claude-workspace-account'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'

export type NativeChatSignInAccountSettings = ClaudeWorkspaceAccountSettings &
  Partial<
    Pick<GlobalSettings, 'activeClaudeManagedAccountId' | 'activeClaudeManagedAccountIdsByRuntime'>
  >

/**
 * The managed Claude account a chat's Sign in must sign in: the one its next start launches on.
 * The host's own answer comes first, as it is the launch's resolution (a pinned launch profile
 * included); until it answers, the same order the launch uses: the workspace's own account, its
 * project's default, then the host-wide selection. Signing in any other account leaves the chat
 * signed out and writes that login into an account it does not belong to.
 */
export function nativeChatSignInAccountId(
  settings: NativeChatSignInAccountSettings | null | undefined,
  input: { hostAccount: AgentSessionClaudeAccount | null; worktreeId: string | null }
): string | null {
  if (!settings) {
    return null
  }
  const fromHost = input.hostAccount?.status === 'ok' ? input.hostAccount.next.accountId : null
  if (isHostClaudeAccount(settings, fromHost)) {
    return fromHost
  }
  return (
    launchClaudeAccountId(settings, null, input.worktreeId) ??
    settings.activeClaudeManagedAccountIdsByRuntime?.host ??
    settings.activeClaudeManagedAccountId ??
    null
  )
}
