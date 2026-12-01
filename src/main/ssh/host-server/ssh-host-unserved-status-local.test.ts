import { describe, expect, it } from 'vitest'
import { unservedHostServerMessage } from './ssh-host-unserved-status'

describe('unservedHostServerMessage (local)', () => {
  it('names a missing server package as a build problem, not an Orca version to downgrade to', () => {
    const message = unservedHostServerMessage({
      route: 'unserved',
      reason: 'orcad_unavailable',
      detail: 'artifacts_unavailable'
    } as Parameters<typeof unservedHostServerMessage>[0])
    expect(message).toContain('no server package for SSH hosts')
    expect(message).not.toContain('older version')
  })

  it('keeps the unsupported-version line for other unavailable reasons', () => {
    const message = unservedHostServerMessage({
      route: 'unserved',
      reason: 'orcad_unavailable',
      detail: 'unsupported_host'
    } as Parameters<typeof unservedHostServerMessage>[0])
    expect(message).toContain('install an older version of Orca')
  })
})
