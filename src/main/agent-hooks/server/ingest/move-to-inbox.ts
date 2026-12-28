import { normalizeAgentReachOutField } from '#shared/agent-status/contracts/agent-reach-out'
import { isRecord } from '#shared/validation/record'
import { isValidPaneKey } from '../panes/pane-cache-keys'
import type { PaneKeyAliases } from '../panes/pane-key-aliases'
import type { HookStatusRows } from '../rows/hook-status-rows'
import type { AgentStatusApplier } from './agent-status-applier'

/**
 * `orca move-to-inbox`: an agent asks to be in the user's Inbox (agent-reach-out.ts). The command
 * posts its pane and message here; the pane's current row is restated with the reach-out, and the
 * listener keeps it so every later status of that agent carries it too.
 */
export class MoveToInbox {
  constructor(
    private readonly parts: {
      rows: Pick<HookStatusRows, 'state' | 'get'>
      aliases: Pick<PaneKeyAliases, 'resolve'>
      applier: Pick<AgentStatusApplier, 'restate'>
    }
  ) {}

  /** Whether the pane had an agent status to carry the reach-out. */
  move(body: unknown): boolean {
    if (!isRecord(body) || typeof body.paneKey !== 'string') {
      return false
    }
    const paneKey = this.parts.aliases.resolve(body.paneKey)
    const reachOut = normalizeAgentReachOutField({ message: body.message, at: Date.now() })
    if (!isValidPaneKey(paneKey) || !reachOut) {
      return false
    }
    const existing = this.parts.rows.get(paneKey)
    if (!existing) {
      return false
    }
    this.parts.rows.state.reachOutByPaneKey.set(paneKey, reachOut)
    // Carry only the row's identity, as Orca's other restatements do.
    const restated = this.parts.applier.restate({
      paneKey,
      tabId: existing.tabId,
      worktreeId: existing.worktreeId,
      connectionId: existing.connectionId,
      providerSession: existing.providerSession,
      launchToken: existing.launchToken,
      hostTurnRevision: existing.hostTurnRevision,
      source: existing.source,
      payload: { ...existing.payload, reachOut }
    })
    return restated !== undefined
  }
}
