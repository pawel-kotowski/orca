import { describe, expect, it, vi } from 'vitest'

const version = vi.hoisted(() => ({ current: '' }))
vi.mock('electron', () => ({ app: { getVersion: () => version.current } }))
vi.mock('../serve-update-handoff', () => ({ hasServeUpdateSupervisor: () => false }))

import { UpdaterSettings } from './updater-settings'

describe('a local build and automatic updates (local)', () => {
  it('never downloads an official release over itself, while a published build does', () => {
    const settings = new UpdaterSettings()
    settings.connect({ getAutomaticUpdateMode: () => 'auto' })
    version.current = '1.4.214-local.1798597767864.8d4f29fdd163'
    expect(settings.isAutomaticDownloadAndInstallEnabled()).toBe(false)
    version.current = '1.4.330'
    expect(settings.isAutomaticDownloadAndInstallEnabled()).toBe(true)
  })
})
