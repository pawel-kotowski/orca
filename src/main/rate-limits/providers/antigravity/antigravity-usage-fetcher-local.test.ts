import { expect, it } from 'vitest'
import type { runProcess } from '@orca/process-host'
import { fetchAntigravityRateLimits } from './antigravity-usage-fetcher'

it('strips Chromium DBUS_SESSION_BUS_ADDRESS=disabled: before spawning agy on Linux', async () => {
  const spawnedEnvs: (NodeJS.ProcessEnv | undefined)[] = []
  const runCommand: typeof runProcess = async (spec) => {
    spawnedEnvs.push(spec.env)
    const stdout = spec.args?.[0] === '--version' ? '1.5.21\n' : '{}'
    return { code: 0, signal: null, stdout, stderr: '', timedOut: false }
  }
  await fetchAntigravityRateLimits({
    runCommand,
    resolveCommand: async () => '/home/user/.local/bin/agy',
    resolveEnvironment: async () => ({
      PATH: '/usr/bin',
      DBUS_SESSION_BUS_ADDRESS: 'disabled:'
    }),
    platform: 'linux',
    now: () => 0
  })
  const usageEnv = spawnedEnvs.at(-1)
  expect(usageEnv?.DBUS_SESSION_BUS_ADDRESS).toBeUndefined()
})
