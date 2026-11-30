import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as LiveAntigravitySessionHolderModule from './live-antigravity-session-holder-local'

const ID = '3553232b-49d5-4efd-aeed-f7172fff4645'

const rows = vi.hoisted(() => ({
  list: [] as { pid: number; ppid: number; command: string; stat?: string }[]
}))
const presence = vi.hoisted(() => ({
  dir: '',
  probeMap: new Map<string, number | null>()
}))

vi.mock(
  '../../shared/process-observation/tables/process-table-snapshot-reader',
  async (original) => ({
    ...(await original<object>()),
    getFreshShellForegroundSnapshot: async () => ({})
  })
)
vi.mock('../../shared/process-observation/tables/process-table-index', () => ({
  getProcessTableIndex: () => ({ byPid: new Map(rows.list.map((row) => [row.pid, row])) }),
  collectDescendantsFromIndex: (_index: unknown, root: number) =>
    rows.list.filter(({ ppid }) => ppid === root)
}))
vi.mock('../runtime/agent-session/ownership/claude-session-records', () => ({
  readClaudeSessionRecords: async () => []
}))
vi.mock('./live-antigravity-session-holder-local', async (original) => {
  const mod = await original<typeof LiveAntigravitySessionHolderModule>()
  return {
    ...mod,
    readAntigravitySessionHolders: (
      options: Parameters<typeof mod.readAntigravitySessionHolders>[0]
    ) =>
      mod.readAntigravitySessionHolders({
        ...options,
        presenceDir: presence.dir,
        probeLockHolders: async (paths) => {
          const out = new Map<string, number | null>()
          for (const p of paths) {
            if (presence.probeMap.has(p)) {
              out.set(p, presence.probeMap.get(p) ?? null)
            }
          }
          return out
        }
      })
  }
})

import { readTerminalProcesses } from '../runtime/agent-session/ownership/structured-chat-terminal-process'
import {
  findLiveAntigravitySessionHolder,
  parseAntigravityLockPid,
  parseLsofFieldOutput,
  readAntigravitySessionHolders
} from './live-antigravity-session-holder-local'

beforeEach(async () => {
  rows.list = []
  presence.probeMap.clear()
  presence.dir = await mkdtemp(join(tmpdir(), 'agy-presence-'))
})

afterEach(() => rm(presence.dir, { recursive: true, force: true }))

describe('live-antigravity-session-holder-local', () => {
  it('parses embedded PIDs and lsof -F pn output', () => {
    expect(parseAntigravityLockPid('80568\n')).toBe(80568)
    expect(parseAntigravityLockPid('{"pid": 4242}')).toBe(4242)
    expect(parseAntigravityLockPid('')).toBeNull()
    expect(parseAntigravityLockPid('not-a-pid')).toBeNull()

    const parsed = parseLsofFieldOutput(
      'p80568\nf54\nn/Users/me/.gemini/antigravity-cli/presence/abc.lock\n'
    )
    expect(parsed.get('/Users/me/.gemini/antigravity-cli/presence/abc.lock')).toBe(80568)
  })

  it('detects live lockfiles with embedded PIDs and ignores dead PIDs', async () => {
    const livePid = 4242
    const deadPid = 9999
    await writeFile(join(presence.dir, `${ID}.lock`), JSON.stringify({ pid: livePid }))
    await writeFile(join(presence.dir, 'stale-session.lock'), `${deadPid}\n`)

    const holders = await readAntigravitySessionHolders({
      presenceDir: presence.dir,
      live: (pid) => pid === livePid
    })
    expect(holders).toEqual([{ sessionId: ID, pid: livePid }])

    expect(
      await findLiveAntigravitySessionHolder(ID, {
        presenceDir: presence.dir,
        live: (pid) => pid === livePid
      })
    ).toEqual({ live: true, pid: livePid, source: 'lockfile' })

    expect(
      await findLiveAntigravitySessionHolder('stale-session', {
        presenceDir: presence.dir,
        live: (pid) => pid === livePid
      })
    ).toEqual({ live: false, pid: null, source: null })
  })

  it('detects live 0-byte flock-held presence locks and live agy CLI resume processes', async () => {
    const lockPath = join(presence.dir, `${ID}.lock`)
    await writeFile(lockPath, '')

    // Unlocked 0-byte file is stale.
    expect(
      await findLiveAntigravitySessionHolder(ID, {
        presenceDir: presence.dir,
        live: () => true,
        probeLockHolders: async () => new Map()
      })
    ).toEqual({ live: false, pid: null, source: null })

    // Locked 0-byte file held by PID 80568 is live.
    expect(
      await findLiveAntigravitySessionHolder(ID, {
        presenceDir: presence.dir,
        live: (pid) => pid === 80568,
        probeLockHolders: async () => new Map([[lockPath, 80568]])
      })
    ).toEqual({ live: true, pid: 80568, source: 'lockfile' })

    // Process command line fallback detects agy --conversation / -conversation / --resume.
    expect(
      await findLiveAntigravitySessionHolder('conv-cli-only', {
        presenceDir: presence.dir,
        live: (pid) => pid === 777,
        processCommands: [{ pid: 777, command: 'agy -conversation conv-cli-only' }]
      })
    ).toEqual({ live: true, pid: 777, source: 'process' })
  })
})

describe('structured-chat-terminal-process integration for Antigravity', () => {
  it('detects live agy processes via command line and presence lockfiles, respecting except', async () => {
    const lockPath = join(presence.dir, `${ID}.lock`)
    await writeFile(lockPath, '')
    presence.probeMap.set(lockPath, 501)
    rows.list = [{ pid: 501, ppid: 10, command: 'agy' }]

    const procs = await readTerminalProcesses()
    expect(procs.runsAnywhere({ agent: 'antigravity', id: ID })).toBe(true)
    // Excluded terminal root pid 10 owns agy pid 501 -> not running elsewhere.
    expect(procs.runsAnywhere({ agent: 'antigravity', id: ID }, [10])).toBe(false)

    // Stale (unlocked) lockfile returns false.
    presence.probeMap.clear()
    const stale = await readTerminalProcesses()
    expect(stale.runsAnywhere({ agent: 'antigravity', id: ID })).toBe(false)

    // Command-line resume with Go single-dash -conversation or --conversation works directly.
    rows.list = [{ pid: 600, ppid: 20, command: `agy -conversation ${ID}` }]
    const cli = await readTerminalProcesses()
    expect(cli.runsAnywhere({ agent: 'antigravity', id: ID })).toBe(true)
    expect(cli.runsAnywhere({ agent: 'antigravity', id: ID }, [20])).toBe(false)
  })
})
