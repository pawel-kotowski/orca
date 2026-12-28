import { hookRootAnswerDeadline } from '#shared/agent-hook-listener/presence/hook-root-attempts'
import {
  drainAgentHookSpoolAsync,
  type SpoolRecord
} from '#shared/agent-hook-listener/transport/agent-hook-spool'
import type { SpoolHookReplay } from '../ingest/spool-hook-replay'
import type { LaunchAuthority } from '../panes/launch-authority'
import type { PaneKeyAliases } from '../panes/pane-key-aliases'
import type { HookServerRun } from './hook-server-run'
import type { HookServerRuntimeEnv } from './hook-server-runtime-env'

/** How often a running server replays hooks its agents spooled while it could not answer. */
const LIVE_SPOOL_DRAIN_INTERVAL_MS = 5000

/**
 * When each pane last had a hook delivered live (never a replay). The live spool drain skips
 * spooled events older than it. It once compared the status row's time instead, which the
 * drain's own replay stamps with "now": a spooled UserPromptSubmit then made the Stop spooled
 * after it look stale, and a finished worker stayed "working" (2026-11-10).
 */
export class LiveHookTimes {
  private readonly atByPaneKey = new Map<string, number>()

  constructor(private readonly aliases: Pick<PaneKeyAliases, 'resolve'>) {}

  note(paneKey: string): void {
    this.atByPaneKey.set(this.aliases.resolve(paneKey), Date.now())
  }

  of(paneKey: string): number | undefined {
    return this.atByPaneKey.get(this.aliases.resolve(paneKey))
  }
}

/**
 * A hook posts with a 1.5 s limit and spools its event when Orca does not answer in time. The
 * spool was replayed only at startup, so an event spooled while Orca ran (busy for a moment)
 * waited for the next restart: a lost Stop left a finished agent "working" (2026-11-08). A
 * running server now replays the spool every few seconds.
 */
export class LiveSpoolDrain {
  private timer: ReturnType<typeof setInterval> | null = null
  private draining = false

  constructor(
    private readonly parts: {
      run: Pick<HookServerRun, 'fence'>
      runtimeEnv: Pick<HookServerRuntimeEnv, 'endpointDir'>
      ownerLoaded: () => boolean
      launchAuthority: Pick<LaunchAuthority, 'tokenHashes'>
      aliases: Pick<PaneKeyAliases, 'resolve'>
      spool: Pick<SpoolHookReplay, 'replay'>
      liveHooks: Pick<LiveHookTimes, 'of'>
    }
  ) {}

  start(): void {
    if (this.timer || !this.parts.runtimeEnv.endpointDir) {
      return
    }
    this.timer = setInterval(() => {
      void this.drain().catch((error: unknown) => {
        console.warn('[agent-hooks] live spool replay failed', error)
      })
    }, LIVE_SPOOL_DRAIN_INTERVAL_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private async drain(): Promise<void> {
    const endpointDir = this.parts.runtimeEnv.endpointDir
    if (this.draining || !endpointDir || !this.parts.ownerLoaded()) {
      return
    }
    const current = this.parts.run.fence()
    this.draining = true
    try {
      await drainAgentHookSpoolAsync({
        endpointDir,
        getPersistedLaunchTokenHash: (paneKey) =>
          this.parts.launchAuthority.tokenHashes.get(this.parts.aliases.resolve(paneKey)),
        ingest: async (record: SpoolRecord) => {
          if (!current()) {
            throw new Error('Status hook spool replay interrupted')
          }
          // Why: a live hook that reached the pane after this one was spooled already says more;
          // replaying the older event would undo it. Spool stamps have whole-second precision.
          // Only live hooks count: this drain's own replays stamp the row with the current time.
          const liveAt = this.parts.liveHooks.of(record.paneKey)
          if (liveAt !== undefined && record.receivedAt + 1000 <= liveAt) {
            return
          }
          await this.parts.spool.replay(record, hookRootAnswerDeadline())
        }
      })
    } finally {
      this.draining = false
    }
  }
}
