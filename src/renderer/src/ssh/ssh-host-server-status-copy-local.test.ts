import { describe, expect, it } from 'vitest'
import { sshHostServerStatusLine } from './ssh-host-server-status-copy'

const t = (_key: string, fallback: string, values?: Record<string, unknown>): string =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? ''))

describe('sshHostServerStatusLine (local)', () => {
  it('names a missing server package as a build problem, not an Orca version to downgrade to', () => {
    const line = sshHostServerStatusLine(
      {
        label: 'box',
        managedServerUnavailable: { reason: 'artifacts_unavailable', appVersion: '1.0.0' }
      },
      undefined,
      t as never
    )
    expect(line?.tone).toBe('destructive')
    expect(line?.text).toContain('no server package for SSH hosts')
    expect(line?.text).not.toContain('older version')
  })

  it('keeps the unsupported-version line for a host Orca has no server for', () => {
    const line = sshHostServerStatusLine(
      {
        label: 'box',
        managedServerUnavailable: { reason: 'unsupported_host', appVersion: '1.0.0' }
      },
      undefined,
      t as never
    )
    expect(line?.text).toContain('Orca has no server build for this system')
  })
})
