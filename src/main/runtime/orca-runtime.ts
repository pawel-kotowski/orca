import type { StatsCollector } from '../stats/collector'
import { attachAgentStatusStore } from './agent-session/status/attach-agent-status-store'
import { installCommandSurfaces } from './construction/install-command-surfaces'
import type { RuntimeConstructionDependencies } from './construction/runtime-construction-dependencies'
import type { RuntimeInstalledCommandSurfaces } from './construction/runtime-installed-command-surfaces'
import type { RuntimeKey } from './construction/runtime-key'
import type { RuntimeStore } from './construction/runtime-store-contract'
import type { RuntimeNotifier } from './client/events/runtime-notifier-contract'
import { installRuntimeLinearCommandSurface } from './integrations/linear/runtime-linear-command-surface'
import { forwardParts } from './parts/forward'
import type { AgentStatusStoreView } from './sidebar-inputs/workspace-facts/workspace-activity-facts-producer'
import type { RuntimeApi } from './parts/runtime-api'
import { runtimeInputs } from './parts/runtime-inputs'
import type { RuntimeParts } from './parts/runtime-part-list'
import { createRuntimeParts } from './parts/runtime-parts'
import { startRuntimeSubscriptions } from './parts/runtime-subscriptions'
import { ClaudeLoginMoveTerminals } from './session-lifecycle/projection/claude-login-move-terminal'

/**
 * The front door of the runtime: RPC handlers, IPC and the CLI call it. Each of its `parts` owns one job
 * and its state, and `RUNTIME_API` lists which of their members are offered here. The file, git, review,
 * skill, repository, browser and automation commands come from `installCommandSurfaces` instead, and the
 * Linear ones from `installRuntimeLinearCommandSurface`.
 */
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- SAFETY: the constructor installs every name of the merged interface.
export class OrcaRuntimeService {
  readonly parts: RuntimeParts
  /** Local: what moving a chat to another Claude login reads of its terminal. */
  private readonly claudeLoginMoves: ClaudeLoginMoveTerminals

  constructor(
    store?: RuntimeStore | null,
    stats?: StatsCollector,
    dependencies?: RuntimeConstructionDependencies
  ) {
    this.parts = createRuntimeParts(this, runtimeInputs(store, stats, dependencies))
    forwardParts(this, this.parts)
    installCommandSurfaces(this, this.parts)
    startRuntimeSubscriptions(this.parts)
    // Local: while any chat is handed to a terminal, from startup on.
    this.parts.chatHost.terminalHolds.start()
    const { host, records, agents, ptyHost, catalog, sessions, launches, usageLimits } = this.parts
    this.claudeLoginMoves = new ClaudeLoginMoveTerminals({
      host,
      records,
      agents,
      ptyHost,
      catalog,
      sessions,
      launches,
      claudePaneOf: (pty) => usageLimits.claudePaneOf(pty)
    })
  }

  attachAgentStatusStore(store: AgentStatusStoreView): () => void {
    return attachAgentStatusStore(this.parts, store)
  }

  /** Local: the window's `orca show` surface; null without a desktop window (`orca serve`). */
  agentShowWindow(): Pick<RuntimeNotifier, 'agentShow' | 'captureWindowPng'> | null {
    return this.parts.window.notifier
  }

  readClaudeMoveTerminal(
    ...args: Parameters<ClaudeLoginMoveTerminals['readClaudeMoveTerminal']>
  ): ReturnType<ClaudeLoginMoveTerminals['readClaudeMoveTerminal']> {
    return this.claudeLoginMoves.readClaudeMoveTerminal(...args)
  }

  readClaudeMoveForeground(
    ...args: Parameters<ClaudeLoginMoveTerminals['readClaudeMoveForeground']>
  ): ReturnType<ClaudeLoginMoveTerminals['readClaudeMoveForeground']> {
    return this.claudeLoginMoves.readClaudeMoveForeground(...args)
  }

  readClaudeMoveLaunch(
    ...args: Parameters<ClaudeLoginMoveTerminals['readClaudeMoveLaunch']>
  ): ReturnType<ClaudeLoginMoveTerminals['readClaudeMoveLaunch']> {
    return this.claudeLoginMoves.readClaudeMoveLaunch(...args)
  }
}

// oxlint-disable-next-line typescript/consistent-type-definitions, typescript/no-unsafe-declaration-merging -- SAFETY: see the class.
export interface OrcaRuntimeService
  extends RuntimeApi, RuntimeInstalledCommandSurfaces, RuntimeKey {}

installRuntimeLinearCommandSurface(OrcaRuntimeService.prototype)
