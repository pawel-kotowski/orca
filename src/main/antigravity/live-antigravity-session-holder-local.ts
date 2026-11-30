import { execFile } from 'node:child_process'
import { readdir, readFile, readlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { commandResumesConversation } from '../runtime/agent-session/ownership/structured-chat-conversation-command'

const execFileAsync = promisify(execFile)

const LOCK_FILE_PATTERN = /^([A-Za-z0-9][A-Za-z0-9-]{0,127})\.lock$/
const CONVERSATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/
const AGY_COMMAND_PATTERN = /\bagy(?:\.exe)?\b|antigravity/i
const LOCK_PROBE_TIMEOUT_MS = 2_000

export type AntigravitySessionHolder = {
  sessionId: string
  /** Holding process PID when known; null when an advisory lock is held without a readable PID. */
  pid: number | null
}

export type AntigravityLockHolderProbe = (
  lockPaths: readonly string[]
) => Promise<Map<string, number | null>>

export type LiveAntigravityHolderResult = {
  live: boolean
  pid: number | null
  source: 'lockfile' | 'process' | null
}

/** Default presence lock directory: `~/.gemini/antigravity-cli/presence`. */
export function antigravityPresenceDir(homePath?: string): string {
  if (homePath) {
    return join(homePath, '.gemini', 'antigravity-cli', 'presence')
  }
  let home: string
  try {
    home = getAppEnvironment().getPath('home')
  } catch {
    home = homedir()
  }
  return join(home, '.gemini', 'antigravity-cli', 'presence')
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) {
    return false
  }
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Parses a PID from a lockfile if present (plain integer or JSON `{ pid }`). */
export function parseAntigravityLockPid(text: string): number | null {
  const trimmed = text.trim()
  if (!trimmed) {
    return null
  }
  if (/^\d+$/.test(trimmed)) {
    const pid = Number(trimmed)
    return Number.isSafeInteger(pid) && pid > 0 ? pid : null
  }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (typeof parsed === 'object' && parsed !== null && 'pid' in parsed) {
      const pid = (parsed as { pid?: unknown }).pid
      return typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 0 ? pid : null
    }
  } catch {
    // Non-JSON / non-PID content: fall back to OS lock inspection.
  }
  return null
}

/** Parses `lsof -F pn` output into a map from file path to holding PID. */
export function parseLsofFieldOutput(stdout: string): Map<string, number> {
  const holders = new Map<string, number>()
  let currentPid: number | null = null
  for (const line of stdout.split('\n')) {
    if (!line) {
      continue
    }
    const tag = line[0]
    const value = line.slice(1)
    if (tag === 'p') {
      const pid = Number(value)
      currentPid = Number.isSafeInteger(pid) && pid > 0 ? pid : null
    } else if (tag === 'n' && currentPid !== null && value) {
      holders.set(value, currentPid)
      holders.set(resolve(value), currentPid)
    }
  }
  return holders
}

async function probeLinuxProcFd(
  lockPaths: readonly string[],
  candidatePids?: readonly number[]
): Promise<Map<string, number | null>> {
  const holders = new Map<string, number | null>()
  const wantedByResolved = new Map<string, string>()
  for (const lockPath of lockPaths) {
    wantedByResolved.set(resolve(lockPath), lockPath)
  }
  let pids: number[]
  if (candidatePids && candidatePids.length > 0) {
    pids = [...candidatePids]
  } else {
    const entries = await readdir('/proc').catch(() => [] as string[])
    pids = entries.filter((name) => /^\d+$/.test(name)).map(Number)
  }
  for (const pid of pids) {
    const fds = await readdir(`/proc/${pid}/fd`).catch(() => [] as string[])
    for (const fd of fds) {
      const target = await readlink(`/proc/${pid}/fd/${fd}`).catch(() => null)
      if (!target) {
        continue
      }
      const cleaned = target.replace(/ \(deleted\)$/, '')
      const original = wantedByResolved.get(resolve(cleaned))
      if (original) {
        holders.set(original, pid)
      }
    }
  }
  return holders
}

async function probeLsof(lockPaths: readonly string[]): Promise<Map<string, number | null>> {
  const holders = new Map<string, number | null>()
  if (lockPaths.length === 0) {
    return holders
  }
  const stdout = await execFileAsync('lsof', ['-F', 'pn', '--', ...lockPaths], {
    timeout: LOCK_PROBE_TIMEOUT_MS
  }).then(
    (result) => result.stdout,
    // lsof exits with status 1 whenever any queried file has no open holder, yet still prints matches.
    (error: { stdout?: string }) => (typeof error?.stdout === 'string' ? error.stdout : '')
  )
  if (!stdout) {
    return holders
  }
  const byPath = parseLsofFieldOutput(stdout)
  for (const lockPath of lockPaths) {
    const pid = byPath.get(lockPath) ?? byPath.get(resolve(lockPath))
    if (pid !== undefined) {
      holders.set(lockPath, pid)
    }
  }
  return holders
}

async function probeFlock(lockPath: string): Promise<boolean> {
  try {
    await execFileAsync('flock', ['-n', lockPath, 'true'], {
      timeout: LOCK_PROBE_TIMEOUT_MS
    })
    return false
  } catch (error) {
    const code = (error as { code?: number | string }).code
    // `flock -n` exits with 1 when another process holds the advisory lock; ENOENT means no flock binary.
    return code === 1
  }
}

/** Inspects 0-byte / flock-held lockfiles on POSIX hosts without blocking. */
export async function probeAntigravityLockHolders(
  lockPaths: readonly string[],
  options: { candidatePids?: readonly number[]; platform?: NodeJS.Platform } = {}
): Promise<Map<string, number | null>> {
  const platform = options.platform ?? process.platform
  if (lockPaths.length === 0 || platform === 'win32') {
    return new Map()
  }
  if (platform === 'linux') {
    const procHolders = await probeLinuxProcFd(lockPaths, options.candidatePids)
    for (const lockPath of lockPaths) {
      if (!procHolders.has(lockPath) && (await probeFlock(lockPath))) {
        procHolders.set(lockPath, null)
      }
    }
    return procHolders
  }
  return probeLsof(lockPaths)
}

const outOfFiles = (error: unknown): boolean =>
  ['EMFILE', 'ENFILE'].includes((error as NodeJS.ErrnoException).code ?? '')

/**
 * Reads all live Antigravity presence lock holders under `~/.gemini/antigravity-cli/presence/`.
 * Verifies embedded PIDs when present, or inspects active OS advisory locks for 0-byte lockfiles.
 */
export async function readAntigravitySessionHolders(
  options: {
    live?: (pid: number) => boolean
    presenceDir?: string
    candidatePids?: readonly number[]
    probeLockHolders?: AntigravityLockHolderProbe
  } = {}
): Promise<AntigravitySessionHolder[]> {
  const dir = options.presenceDir ?? antigravityPresenceDir()
  const isLive = options.live ?? isPidAlive
  let entries: string[]
  try {
    entries = await readdir(dir)
  } catch (error) {
    if (outOfFiles(error)) {
      throw error
    }
    return []
  }
  const holders: AntigravitySessionHolder[] = []
  const needProbe: { sessionId: string; lockPath: string }[] = []
  for (const name of entries) {
    const match = LOCK_FILE_PATTERN.exec(name)
    if (!match) {
      continue
    }
    const sessionId = match[1]!
    const lockPath = join(dir, name)
    let text: string
    try {
      text = await readFile(lockPath, 'utf8')
    } catch (error) {
      if (outOfFiles(error)) {
        throw error
      }
      continue
    }
    const pid = parseAntigravityLockPid(text)
    if (pid !== null) {
      if (isLive(pid)) {
        holders.push({ sessionId, pid })
      }
      continue
    }
    needProbe.push({ sessionId, lockPath })
  }
  if (needProbe.length === 0) {
    return holders
  }
  // When a process-table scan proved zero agy processes exist, 0-byte lockfiles are stale.
  if (
    !options.probeLockHolders &&
    options.candidatePids !== undefined &&
    options.candidatePids.length === 0
  ) {
    return holders
  }
  const probe =
    options.probeLockHolders ??
    ((paths: readonly string[]) =>
      probeAntigravityLockHolders(paths, { candidatePids: options.candidatePids }))
  const probed = await probe(needProbe.map((item) => item.lockPath))
  for (const item of needProbe) {
    if (!probed.has(item.lockPath)) {
      continue
    }
    const pid = probed.get(item.lockPath) ?? null
    if (pid === null || isLive(pid)) {
      holders.push({ sessionId: item.sessionId, pid })
    }
  }
  return holders
}

/**
 * Checks whether a specific Antigravity conversation is currently held live by a presence lockfile
 * or by a live `agy` process referencing `--conversation <id>` / `--resume <id>`.
 */
export async function findLiveAntigravitySessionHolder(
  sessionId: string,
  options: {
    presenceDir?: string
    live?: (pid: number) => boolean
    probeLockHolders?: AntigravityLockHolderProbe
    processCommands?: readonly { pid: number; command: string }[]
  } = {}
): Promise<LiveAntigravityHolderResult> {
  const trimmedId = sessionId.trim()
  if (!CONVERSATION_ID_PATTERN.test(trimmedId)) {
    return { live: false, pid: null, source: null }
  }
  const isLive = options.live ?? isPidAlive
  const lockPath = join(options.presenceDir ?? antigravityPresenceDir(), `${trimmedId}.lock`)
  const text = await readFile(lockPath, 'utf8').catch(() => null)
  if (text !== null) {
    const pid = parseAntigravityLockPid(text)
    if (pid !== null) {
      if (isLive(pid)) {
        return { live: true, pid, source: 'lockfile' }
      }
    } else {
      const probe = options.probeLockHolders ?? probeAntigravityLockHolders
      const probed = await probe([lockPath])
      if (probed.has(lockPath)) {
        const holderPid = probed.get(lockPath) ?? null
        if (holderPid === null || isLive(holderPid)) {
          return { live: true, pid: holderPid, source: 'lockfile' }
        }
      }
    }
  }
  if (options.processCommands) {
    for (const proc of options.processCommands) {
      if (
        AGY_COMMAND_PATTERN.test(proc.command) &&
        commandResumesConversation(proc.command, trimmedId) &&
        isLive(proc.pid)
      ) {
        return { live: true, pid: proc.pid, source: 'process' }
      }
    }
  }
  return { live: false, pid: null, source: null }
}
