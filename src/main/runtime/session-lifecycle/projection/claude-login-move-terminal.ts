import { isRemoteRuntimePtyId } from '../../../../shared/remote-runtime/remote-runtime-pty-id'
import { recognizeAgentProcess } from '../../../../shared/agent-status/process/agent-process-recognition'
import { isShellProcess } from '../../../../shared/agent-status/process/shell-process-detection'
import { mainAgentState } from '../../../../shared/agent-status/lifecycle/main-agent-status'
import { resolveResumeLaunchRecipe } from '../../../../shared/agent-launch/choices/resume-launch-recipe'
import { agentLaunchQuotingShell } from '../../../../shared/agent-launch/startup/agent-launch-runtime'
import type { AgentStartupShell } from '../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import type { SleepingAgentLaunchConfig } from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import type {
  ClaudeMoveForeground,
  ClaudeMoveTerminal
} from '../../../claude-accounts/session-login/claude-login-move'
import type { RuntimeHost } from '../../construction/runtime-host-contract'
import type { PaneAgents } from '../../agent-session/status/pane-agents-contract'
import type { PtyHost } from '../../terminal/lifecycle/pty-host-contract'
import type { TerminalLaunches } from '../../terminal/launch/terminal-launches-contract'
import type { TerminalRecords } from '../../terminal/records/terminal-records-contract'
import type { RuntimePtyWorktreeRecord } from '../../terminal/records/runtime-terminal-state-records'
import type { WorkspaceLookups } from '../../workspaces/catalog/workspace-lookups-contract'
import type { SavedSessions } from '../../workspaces/session-hosts/saved-sessions-contract'
import type { ClaudeRunningPaneMoves } from './claude-running-pane-account-move'

export type ClaudeLoginMoveTerminalsDeps = {
  host: Pick<RuntimeHost, 'store'>
  records: Pick<TerminalRecords, 'getLivePtyForHandle' | 'paneOfPty'>
  agents: Pick<PaneAgents, 'getAgentStatusRowsForPane'>
  ptyHost: Pick<PtyHost, 'ptyController'>
  catalog: Pick<WorkspaceLookups, 'resolveTerminalWorkspaceLaunchScope'>
  sessions: Pick<SavedSessions, 'getWorkspaceSessionForWorktree'>
  launches: Pick<TerminalLaunches, 'resolveAgentLaunchRuntime'>
  claudePaneOf(pty: RuntimePtyWorktreeRecord): ReturnType<ClaudeRunningPaneMoves['paneOf']>
}

/** Local: what moving a chat to another Claude login needs of its terminal (claude-login-move). */
export class ClaudeLoginMoveTerminals {
  constructor(private readonly deps: ClaudeLoginMoveTerminalsDeps) {}

  /** This host's own live terminal and the Claude conversation it holds; null for any other. */
  readClaudeMoveTerminal(handle: string): ClaudeMoveTerminal | null {
    const { records, agents } = this.deps
    const pty = records.getLivePtyForHandle(handle)?.pty
    if (
      !pty?.connected ||
      pty.connectionId !== null ||
      pty.isWsl ||
      isRemoteRuntimePtyId(pty.ptyId)
    ) {
      return null
    }
    const { paneKey } = records.paneOfPty(pty)
    const session = this.deps.claudePaneOf(pty)?.session ?? null
    const row = paneKey
      ? agents
          .getAgentStatusRowsForPane(paneKey)
          .find((candidate) => candidate.agentType === 'claude' && !candidate.providerSessionOnly)
      : undefined
    return {
      ptyId: pty.ptyId,
      paneKey: paneKey ?? null,
      session: session && {
        id: session.id,
        transcriptPath: session.transcriptPath ?? null,
        cwd: session.cwd ?? null
      },
      turnRunning: row !== undefined && mainAgentState(row) !== 'done',
      backgroundWork: row !== undefined && mainAgentState(row) === 'done' && row.state !== 'done'
    }
  }

  async readClaudeMoveForeground(handle: string): Promise<ClaudeMoveForeground> {
    const pty = this.deps.records.getLivePtyForHandle(handle)?.pty
    const controller = this.deps.ptyHost.ptyController
    if (!pty || !controller) {
      return 'other'
    }
    const fresh = await controller.confirmForegroundProcess?.(pty.ptyId).catch(() => null)
    const name = fresh ?? (await controller.getForegroundProcess(pty.ptyId).catch(() => null))
    if (recognizeAgentProcess(name)?.agent === 'claude') {
      return 'claude'
    }
    return name && isShellProcess(name) ? 'shell' : 'other'
  }

  /** How this pane's Claude is launched: its recorded recipe, its shell and its workspace folder. */
  async readClaudeMoveLaunch(
    handle: string
  ): Promise<{ recipe: SleepingAgentLaunchConfig; shell: AgentStartupShell; path: string } | null> {
    const { records, catalog, sessions, launches, host } = this.deps
    const pty = records.getLivePtyForHandle(handle)?.pty
    if (!pty) {
      return null
    }
    const workspace = await catalog.resolveTerminalWorkspaceLaunchScope(`id:${pty.worktreeId}`)
    const { paneKey } = records.paneOfPty(pty)
    const record = paneKey
      ? sessions.getWorkspaceSessionForWorktree(pty.worktreeId)?.sleepingAgentSessionsByPaneKey?.[
          paneKey
        ]
      : undefined
    return {
      recipe: resolveResumeLaunchRecipe(
        pty.launchConfig ?? record?.launchConfig,
        'claude',
        this.deps.claudePaneOf(pty)?.session,
        host.store?.getSettings() ?? null
      ),
      shell: agentLaunchQuotingShell(launches.resolveAgentLaunchRuntime(workspace, 'claude')),
      path: workspace.path
    }
  }
}
