import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const userData = mkdtempSync(join(tmpdir(), 'orca-queue-log-'))
vi.mock('../../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => userData })
}))

import { RuntimeRpcCallQueuePool } from '../../../../shared/remote-runtime/rpc/runtime-rpc-call-queue'
import {
  describeRuntimeCallsInFlight,
  trackRuntimeCall
} from './runtime-call-queue-overload-log-local'

afterEach(() => rmSync(join(userData, 'logs'), { recursive: true, force: true }))

describe('runtime call queue overload log', () => {
  it('names the calls that filled a full queue', async () => {
    // One running slot and room for two waiting calls.
    const pool = new RuntimeRpcCallQueuePool(1, 1, 2, 100)
    const hold: (() => void)[] = []
    const slow = () => new Promise<void>((resolve) => hold.push(resolve))
    const calls = [
      trackRuntimeCall('box', 'files.stat', () => pool.enqueue('box', 'files.stat', slow)),
      trackRuntimeCall('box', 'files.stat', () => pool.enqueue('box', 'files.stat', slow)),
      trackRuntimeCall('box', 'git.status', () => pool.enqueue('box', 'git.status', slow))
    ]
    expect(describeRuntimeCallsInFlight('box')).toBe('files.stat×2 git.status×1')
    await expect(
      trackRuntimeCall('box', 'git.history', () => pool.enqueue('box', 'git.history', slow))
    ).rejects.toThrow('Remote runtime call queue is full')
    await vi.waitFor(() =>
      expect(readFileSync(join(userData, 'logs', 'glass-diagnostics.log'), 'utf8')).toContain(
        'runtime-queue-full {"environment":"box","refused":"git.history","scope":"selector"} in flight: files.stat×2 git.status×1'
      )
    )
    while (hold.length || describeRuntimeCallsInFlight('box')) {
      hold.shift()?.()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    await Promise.all(calls)
    expect(describeRuntimeCallsInFlight('box')).toBe('')
  })
})
