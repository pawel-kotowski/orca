// The Claude routing of a terminal's spawn. Why apart from claude-profile-installed-router.ts: the
// scanner workers load that file, and their bundle must stay under main-chunk-budget-guard.ts.
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  CLAUDE_RESUME_CONFIG_DIR_ENV,
  CLAUDE_WORKSPACE_ACCOUNT_ENV
} from '../../../../shared/agent-launch/startup/claude-launch-account-env'
import type { ClaudeAccountSelectionTarget } from '../../selection/runtime-selection'
import { readUserClaudeConfigDir } from '../claude-profile-paths'
import { getClaudeProfileRouter } from './claude-profile-installed-router'
import { usableClaudeResumeFolder, withClaudeResumeFolder } from './claude-resume-folder-env'

/** Route a host spawn to its launch's or workspace's own Claude account when it has one. */
export function claudeSpawnSelectionTarget(
  target: ClaudeAccountSelectionTarget,
  spawn: { env?: Record<string, string>; worktreeId?: string }
): ClaudeAccountSelectionTarget {
  const router = getClaudeProfileRouter()
  if (target.runtime === 'wsl' || !router) {
    return target
  }
  const accountId = router.accountForLaunch(
    spawn.env?.[CLAUDE_WORKSPACE_ACCOUNT_ENV],
    spawn.worktreeId
  )
  return accountId ? { ...target, workspaceAccountId: accountId } : target
}

/**
 * The folder a resumed Claude runs in when its resume names one this host can use (a session
 * that last ran outside every Orca-managed profile). Such a spawn skips the routed account's own
 * auth preparation, whose env patch would put the pane back on that account.
 */
export function claudeResumeFolderFor(
  env: Record<string, string> | undefined,
  target: ClaudeAccountSelectionTarget
): string | null {
  const folder = env?.[CLAUDE_RESUME_CONFIG_DIR_ENV]
  return folder && target.runtime !== 'wsl' && usableClaudeResumeFolder(folder) ? folder : null
}

export function withClaudeProfileTerminalEnv<Env extends Record<string, string> | undefined>(
  env: Env,
  target: ClaudeAccountSelectionTarget
): Env | Record<string, string> {
  // The request is routed here; the agent itself never needs it.
  const {
    [CLAUDE_WORKSPACE_ACCOUNT_ENV]: _requested,
    [CLAUDE_RESUME_CONFIG_DIR_ENV]: resumeFolder,
    ...rest
  } = env ?? {}
  void _requested
  const routedEnv =
    env && (CLAUDE_WORKSPACE_ACCOUNT_ENV in env || CLAUDE_RESUME_CONFIG_DIR_ENV in env) ? rest : env
  const router = getClaudeProfileRouter()
  const profileEnv = router?.terminalEnv(target)
  const merged = profileEnv ? { ...routedEnv, ...profileEnv } : routedEnv
  if (!resumeFolder || target.runtime === 'wsl') {
    return merged
  }
  // Why after the account's env: a resumed session runs in the folder it last ran in.
  const userConfigDir = router ? router.userConfigDir() : readUserClaudeConfigDir(process.env)
  return withClaudeResumeFolder(merged ?? {}, resumeFolder, {
    systemDefaultHome: router?.systemDefaultHome() ?? userConfigDir ?? join(homedir(), '.claude'),
    userConfigDir,
    routed: Boolean(profileEnv)
  })
}
