import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { claudeConfigDirEnv } from '../../claude-accounts/session-login/claude-host-logins-read'
import { claudeStateFileAsync } from '../../claude-accounts/sign-in/claude-account-folder'
import type { AgentHookServer } from '../server/agent-hook-server'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { RuntimeParts } from '../../runtime/parts/runtime-part-list'
import { antigravityIdleCompactionLimitSpent } from './idle-compaction-account-limit'
import { resolveAntigravityTranscriptPath } from './idle-compaction-antigravity-facts-local'
import { readIdleCompactionSessionFacts } from './idle-compaction-session-facts'
import { structuredIdleCompactionTarget } from './idle-compaction-structured-chat'
import { IDLE_COMPACTION_MIN_TOKENS, IdleCompactionScheduler } from './idle-compaction-scheduler'

type IdleCompactionRuntime = Pick<
  OrcaRuntimeService,
  'getTerminalHandleForPaneKey' | 'getUsageRateLimits'
> & { readonly parts: Pick<RuntimeParts, 'mail' | 'input'> }

async function readJson(path: string): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = JSON.parse(await readFile(path, 'utf8'))
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Claude's own switches turn Orca's fallback off too: `idleCompaction: false` or auto-compact off.
 *  The config folder is the transcript's (`<config>/projects/<project>/<session>.jsonl`). */
export async function claudeAllowsIdleCompaction(
  transcriptPath: string,
  accountDir: string | null = null
): Promise<boolean> {
  const marker = transcriptPath.lastIndexOf('/projects/')
  // Local: a chat's transcript may be reached through its account's link to another folder.
  const configDir = accountDir ?? (marker === -1 ? null : transcriptPath.slice(0, marker))
  if (configDir === null) {
    return true
  }
  const globalConfigFile =
    accountDir === null
      ? join(configDir, '.claude.json')
      : await claudeStateFileAsync(claudeConfigDirEnv(accountDir))
  const [settings, globalConfig] = await Promise.all([
    readJson(join(configDir, 'settings.json')),
    readJson(globalConfigFile)
  ])
  return (
    settings?.idleCompaction !== false &&
    settings?.autoCompactEnabled !== false &&
    globalConfig?.autoCompactEnabled !== false
  )
}

function minTokensFromEnv(): number {
  const raw = Number(process.env.ORCA_IDLE_COMPACT_MIN_TOKENS)
  return Number.isFinite(raw) && raw > 0 ? raw : IDLE_COMPACTION_MIN_TOKENS
}

function decisionLog(): (line: string) => void {
  let dir: string | null = null
  try {
    dir = join(getAppEnvironment().getPath('userData'), 'logs')
  } catch {
    dir = null
  }
  return (line) => {
    console.info(`[idle-compaction] ${line}`)
    if (dir) {
      const target = dir
      void mkdir(target, { recursive: true })
        .then(() => appendFile(join(target, 'idle-compaction.log'), `${line}\n`))
        .catch(() => {})
    }
  }
}

/** Arms Orca's idle compaction on whichever host runs the hook server (Electron or orcad).
 *  `ORCA_IDLE_COMPACTION=0` turns it off; `ORCA_IDLE_COMPACT_MIN_TOKENS` moves the 200k floor. */
export function installIdleCompaction(
  server: Pick<AgentHookServer, 'subscribeEnrichedStatus'>,
  getRuntime: () => IdleCompactionRuntime | null
): () => void {
  if (process.env.ORCA_IDLE_COMPACTION === '0') {
    return () => {}
  }
  const scheduler = new IdleCompactionScheduler({
    now: Date.now,
    setTimer: (run, ms) => {
      const timer = setTimeout(run, ms)
      timer.unref?.()
      return { cancel: () => clearTimeout(timer) }
    },
    minTokens: minTokensFromEnv(),
    allowedBySettings: (agent, transcriptPath, accountDir) =>
      agent === 'claude'
        ? claudeAllowsIdleCompaction(transcriptPath, accountDir)
        : Promise.resolve(true),
    readFacts: readIdleCompactionSessionFacts,
    resolveTranscriptPath: (agent, sessionId) =>
      agent === 'antigravity' ? resolveAntigravityTranscriptPath(sessionId) : Promise.resolve(null),
    limitSpent: (agent) =>
      agent === 'antigravity'
        ? antigravityIdleCompactionLimitSpent(getRuntime()?.getUsageRateLimits() ?? null)
        : Promise.resolve(false),
    terminalHandle: (paneKey) => getRuntime()?.getTerminalHandleForPaneKey(paneKey) ?? null,
    inputHold: (handle) => {
      const runtime = getRuntime()
      if (!runtime) {
        return 'no_runtime'
      }
      return runtime.parts.mail.readTerminalMailHold(handle)?.kind ?? null
    },
    sendCompact: async (handle) => {
      const runtime = getRuntime()
      if (!runtime) {
        throw new Error('no_runtime')
      }
      const sent = await runtime.parts.input.sendTerminalAgentPrompt(handle, '/compact', {
        inputKind: 'driving',
        acceptQueued: true,
        observationTimeoutMs: 0,
        onPermission: 'refuse'
      })
      if (!sent.accepted) {
        throw new Error('not_accepted')
      }
    },
    chats: structuredIdleCompactionTarget(() => getRuntime()?.getUsageRateLimits() ?? null),
    log: decisionLog()
  })
  const unsubscribe = server.subscribeEnrichedStatus((event) => scheduler.onStatus(event))
  return () => {
    unsubscribe()
    scheduler.dispose()
  }
}
